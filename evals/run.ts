// Plays the grading scenarios against the sandboxed agent (aex run, with
// local/aexrun.log) and records what happened in evals/results/<run>.json.
//   bun evals/run.ts [scenario-id …]
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { AgentClient, formatFileReference } from "portal-protocol/v1";
import type { AppState } from "../src/agent/state.ts";
import { type PinSpec, type Scenario, SCENARIOS } from "./scenarios.ts";

const root = join(import.meta.dir, "..");
const log = readFileSync(join(root, "local/aexrun.log"), "utf8");
const token = [...log.matchAll(/agentBearer=([0-9a-f]+)/g)].at(-1)?.[1];
const sid = [...log.matchAll(/New session ([0-9a-f-]+)/g)].at(-1)?.[1];
const dir = `${process.env.HOME}/.aex/sessions/${sid}`;
const state = (): AppState => JSON.parse(readFileSync(`${dir}/state-root/project.json`, "utf8"));
const client = new AgentClient({ baseUrl: "http://localhost:4791", bearerToken: token });
const sleep = (ms: number) => Bun.sleep(ms);

async function idle(ms = 400_000) {
  const end = Date.now() + ms;
  for (;;) {
    const s = state();
    const busy = s.jobs.some((j) => j.status === "cutting" || j.status === "checking")
      || s.pins.some((p) => ["queued", "cutting", "checking"].includes(p.status))
      || s.cast?.status === "reading" || s.cast?.status === "cutting" || s.suggestions?.status === "writing" || s.tidying;
    if (!busy) return;
    if (Date.now() > end) throw new Error("timed out waiting for work");
    await sleep(2000);
  }
}

function findTarget(s: AppState, spec: PinSpec) {
  if (spec.background) return { pieceId: null, part: null, at: [350, 120] as [number, number] };
  for (const p of [...s.project.pieces].reverse()) {
    const a = s.assets[p.assetId] ?? { name: p.assetId, parts: [] as { name: string }[] };
    if (!spec.piece.test(`${a.name} ${p.assetId}`)) continue;
    const part = spec.part ? a.parts.find((x) => spec.part!.test(x.name))?.name ?? null : null;
    if (spec.part && !part && a.parts.length) continue;
    return { pieceId: p.id, part, at: [p.x, p.y - 120] as [number, number] };
  }
  return undefined;
}

async function play(sc: Scenario) {
  const session = await client.createSession();
  await session.connect();
  let sceneId = "";
  const said: string[] = [];
  session.onEvent((e) => {
    const p = e.payload as { type: string; sceneId?: string; content?: { type: string; text?: string; uri?: string }[] };
    if (p.type === "setScene" && p.sceneId) sceneId = p.sceneId;
    if (p.type === "messageEnd") said.push((p.content ?? []).map((b) => (b.type === "text" ? b.text : `[${b.uri}]`)).join(""));
  });
  for (let i = 0; i < 40 && !sceneId; i++) {
    for (const e of session.log) if (e.payload.type === "setScene") sceneId = (e.payload as { sceneId: string }).sceneId;
    if (!sceneId) await sleep(500);
  }
  if (!sceneId) throw new Error("no scene was installed");
  // A scene call, as the kit sends it: { id, args }.
  const custom = (name: string, args: unknown = {}) => session.custom(sceneId, name, { id: crypto.randomUUID(), args } as never);
  const out: Record<string, unknown> = { id: sc.id, who: sc.who, asked: sc.asked };
  await custom("project.startOver");
  await sleep(1500);
  const jobsBefore = state().jobs.map((j) => j.id);
  const t0 = Date.now();
  let firstPicture: number | undefined;
  const pinReports: unknown[] = [];
  for (const step of sc.steps) {
    if ("say" in step && !("photos" in step)) {
      await session.promptAndWait(step.say);
      await idle();
      firstPicture ??= (Date.now() - t0) / 1000;
    } else if ("photos" in step) {
      for (const photo of step.photos) {
        const { file } = await session.uploadFile(new Uint8Array(readFileSync(join(root, photo))), { name: basename(photo), mimeType: photo.endsWith(".png") ? "image/png" : "image/jpeg" });
        await session.promptAndWait([{ type: "text", text: step.say }, { type: "resource", uri: formatFileReference(file.path, file.sha256) }]);
      }
      await idle();
      out.cast = state().cast?.sheets;
      if (step.cut) {
        await custom("cast.cut");
        await sleep(1500);
        await idle();
      }
      firstPicture ??= (Date.now() - t0) / 1000;
    } else if ("event" in step) {
      await custom(step.event, step.args ?? {});
      await sleep(1500);
      await idle();
    } else if ("export" in step) {
      await custom("export.file", { kind: step.export });
      await sleep(20000);
      out[`export_${step.export}`] = said.filter((s) => s.includes("files:exports")).at(-1);
    } else if ("pins" in step) {
      const before = state();
      const targets = step.pins.map((spec) => ({ spec, target: findTarget(before, spec) }));
      for (const { spec, target } of targets) {
        if (!target) {
          pinReports.push({ note: spec.note, error: "no piece matched" });
          continue;
        }
        await custom("pin.add", { ...target, note: spec.note });
      }
      await sleep(1500);
      const tp = Date.now();
      await custom("pins.apply");
      await sleep(1500);
      await idle();
      const after = state();
      const touched = new Set(targets.map((t) => t.target?.pieceId).filter(Boolean));
      // Scope: every piece no pin pointed at is unchanged.
      const changed = before.project.pieces.filter((p) => !touched.has(p.id)
        && JSON.stringify(p) !== JSON.stringify(after.project.pieces.find((q) => q.id === p.id)))
        .filter((p) => !targets.some((t) => t.spec.background)); // a background pin may add pieces
      const added = after.project.pieces.filter((p) => !before.project.pieces.some((q) => q.id === p.id));
      for (const pin of after.pins) pinReports.push({ n: pin.n, note: pin.note, on: pin.pieceId, part: pin.part, status: pin.status, checker: pin.checker, error: pin.error });
      out.pinSeconds = (Date.now() - tp) / 1000;
      out.outOfScope = changed.map((p) => p.id);
      out.addedByBackground = added.map((p) => p.assetId);
      for (const pin of after.pins) if (pin.status === "ready") await custom("pin.accept", { id: pin.id });
    }
  }
  out.firstPictureSeconds = firstPicture;
  out.totalSeconds = (Date.now() - t0) / 1000;
  out.pins = pinReports;
  const s = state();
  const mine = s.jobs.filter((j) => !jobsBefore.includes(j.id));
  out.jobs = mine.length;
  out.failedJobs = mine.filter((j) => j.status === "failed").map((j) => `${j.label}: ${j.error}`);
  out.pieces = s.project.pieces.map((p) => s.assets[p.assetId]?.name ?? p.assetId);
  out.project = s.project;
  out.assets = Object.fromEntries(s.project.pieces.filter((p) => s.assets[p.assetId]).map((p) => [p.assetId, s.assets[p.assetId]]));
  out.suggestions = s.suggestions;
  // The vision judge.
  const before = s.spike.length;
  await session.promptAndWait(`/judge ${sc.asked}`);
  for (let i = 0; i < 60 && state().spike.length === before; i++) await sleep(1000);
  const raw = state().spike.at(-1)?.errors?.[0] ?? "";
  try {
    out.judge = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1));
  } catch {
    out.judge = raw;
  }
  out.said = said.slice(-6);
  return out;
}

const only = process.argv.slice(2);
const run = new Date().toISOString().slice(0, 16).replace(/[T:]/g, "-");
mkdirSync(join(root, "evals/results"), { recursive: true });
const results: unknown[] = [];
for (const sc of SCENARIOS.filter((s) => !only.length || only.includes(s.id))) {
  console.log(`▶ ${sc.id}`);
  try {
    results.push(await play(sc));
  } catch (error) {
    results.push({ id: sc.id, error: String(error) });
  }
  writeFileSync(join(root, `evals/results/${run}.json`), JSON.stringify(results, null, 1));
  const r = results.at(-1) as { judge?: unknown; firstPictureSeconds?: number; outOfScope?: string[]; error?: string };
  console.log(`  first picture ${r.firstPictureSeconds}s · judge ${JSON.stringify(r.judge)} · out of scope ${JSON.stringify(r.outOfScope ?? [])}${r.error ? ` · ERROR ${r.error}` : ""}`);
}
console.log(`evals/results/${run}.json`);
process.exit(0);
