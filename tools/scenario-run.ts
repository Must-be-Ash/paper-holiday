// Plays one scenario against the sandboxed agent (aex run with local/aexrun.log)
// and renders the card when every cut has landed.
//   bun tools/scenario-run.ts <name> "<words>" [picture …]
// FIRST="an ask" is sent on its own before. Writes local/scenarios/<name>.png and .json.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { AgentClient, formatFileReference } from "portal-protocol/v1";
import { STARTER_BY_ID } from "../library/starter/index.ts";
import { exportSvg } from "../src/export/picture.ts";
import { render } from "../src/paper/raster.ts";

const [name, words, ...pictures] = process.argv.slice(2);
const root = join(import.meta.dir, "..");
const log = readFileSync(process.env.AEX_LOG ?? join(root, "local/aexrun.log"), "utf8");
const token = [...log.matchAll(/agentBearer=([0-9a-f]+)/g)].at(-1)?.[1];
const session = await new AgentClient({ baseUrl: `http://localhost:${process.env.AGENT_PORT ?? 4791}`, bearerToken: token }).createSession();
const said: string[] = [];
session.onEvent((e) => {
  const p = e.payload as { type: string; content?: { type: string; text?: string }[] };
  if (p.type === "messageEnd") said.push((p.content ?? []).map((b) => b.text ?? "").join(""));
});
// A sandbox keeps one state for every connection: run one scenario per sandbox.
const logFile = process.env.AEX_LOG ?? join(root, "local/aexrun.log");
const stateFile = () => {
  const sid = [...readFileSync(logFile, "utf8").matchAll(/New session ([0-9a-f-]+)/g)].at(-1)?.[1];
  return sid ? `${process.env.HOME}/.aex/sessions/${sid}/state-root/project.json` : "";
};
const state = () => {
  const f = stateFile();
  return f && existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : undefined;
};
const busy = () => {
  const s = state();
  return !s || s.jobs.some((j: { status: string }) => j.status === "cutting" || j.status === "checking") || ["reading", "cutting"].includes(s.cast?.status);
};
const settle = async () => {
  const start = Date.now();
  for (let quiet = 0; quiet < 3 && Date.now() - start < 12 * 60_000; ) {
    await Bun.sleep(8000);
    quiet = busy() ? 0 : quiet + 1;
  }
};
const started = Date.now();
if (process.env.FIRST) {
  await session.promptAndWait([{ type: "text", text: process.env.FIRST }]);
  await settle();
}
const blocks: unknown[] = [];
for (const p of pictures) {
  const mimeType = p.endsWith(".png") ? "image/png" : "image/jpeg";
  const { file: f } = await session.uploadFile(new Uint8Array(readFileSync(p)), { name: basename(p), mimeType });
  blocks.push({ type: "resource", uri: formatFileReference(f.path, f.sha256), mimeType });
}
await session.promptAndWait([{ type: "text", text: words! }, ...(blocks as never[])]);
await settle();
const s = state();
mkdirSync(join(root, "local/scenarios"), { recursive: true });
const svg = exportSvg(s.project, (id: string) => s.assets?.[id] ?? STARTER_BY_ID.get(id));
await Bun.write(join(root, `local/scenarios/${name}.png`), (await render(svg, { width: 700 })).png);
const dolls = s.project.pieces.filter((p: { id: string }) => p.id.startsWith("doll-")).map((p: { assetId: string }) => {
  const a = s.assets[p.assetId];
  return { name: a?.name, photoFace: Boolean(a?.photoExact), parts: a?.parts.map((x: { name: string }) => x.name) };
});
writeFileSync(join(root, `local/scenarios/${name}.json`), JSON.stringify({ name, first: process.env.FIRST, words, pictures, seconds: Math.round((Date.now() - started) / 1000), said, figures: s.cast?.sheets?.map((x: { label: string; features: string[] }) => [x.label, x.features[0]]), refs: s.refs, dolls, jobs: s.jobs.map((j: { label: string; status: string; error?: string }) => [j.label.slice(0, 80), j.status, j.error]) }, null, 2));
console.log(name, "done", Math.round((Date.now() - started) / 1000), "s");
process.exit(0);
