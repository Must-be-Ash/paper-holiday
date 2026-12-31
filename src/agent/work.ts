// Background work, run in tasks: cutting, checking, and fixing pins. A task
// never changes state; it emits events whose handlers do (in app.ts).
import type { Task } from "@5d-tech/scene-loop";
import { checkPiece, type CompleteAny } from "../cutter/check.ts";
import { type Complete, type CutOptions, cutPiece } from "../cutter/cut.ts";
import { recutParts } from "../cutter/part.ts";
import { relatedParts } from "../cutter/related.ts";
import { extractJson } from "../cutter/validate.ts";
import type { Op } from "../doc/ops.ts";
import { exportSvg } from "../export/picture.ts";
import { render } from "../paper/raster.ts";
import type { Asset } from "../paper/types.ts";
import { type AppState, assetIn, newId, outOfScope, type Pin } from "./state.ts";
import { PAPERS } from "../paper/palette.ts";
import { cropFace, cutFace, imageSize, lean, type Outline, outlineProof, turnHead } from "./faces.ts";
import { dataUrl, loadPhoto, type Photo } from "./photos.ts";
import type { Head } from "./rig.ts";
import { FINDER_SYSTEM, OUTLINE_CHECK, parseOutline, parsePoint, parseReferences, parseSheets, READER_SYSTEM, waitForFile } from "./people.ts";
import { CATALOG, projectSummary } from "./turn.ts";

type T = Task<AppState, unknown>;
const completer = (task: T): Complete => (model, messages) => task.complete(model, messages);
const seer = (task: T): CompleteAny => (model, messages) => task.complete(model, messages as never);

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 24) || "piece";

/** Look at a result; on a fail, try once more with what the checker said. */
async function checked(
  task: T, asked: string, first: Asset, again: (reason: string) => Promise<Asset | undefined>,
): Promise<{ asset: Asset; checker: string }> {
  try {
    const c1 = await checkPiece(seer(task), first, asked);
    if (c1.pass) return { asset: first, checker: c1.sees };
    task.progress("Fixing what the checker saw…");
    const second = await again(c1.reason);
    if (!second) return { asset: first, checker: `Checker: ${c1.reason}` };
    const c2 = await checkPiece(seer(task), second, asked);
    return { asset: second, checker: c2.pass ? c2.sees : `Checker: ${c2.reason}` };
  } catch (error) {
    // A checker that can't run (no vision) never blocks the cut.
    return { asset: first, checker: `(not checked: ${(error as Error).message})` };
  }
}

/** Cut a new piece for a job; emits cut.done. */
export async function runCut(task: T, jobId: string, prompt: string, options: CutOptions & { check?: boolean } = {}) {
  // A cut must always end: a model that times out or a broker that's down
  // fails the job with a message instead of leaving it "cutting" forever.
  try {
    await cutJob(task, jobId, prompt, options);
  } catch (first) {
    // Usually a piece too big to answer in time: try once more, simpler.
    try {
      task.progress("That took too long; cutting a simpler one…");
      await cutJob(task, jobId, `${prompt}. Keep it simple: at most 8 parts and 40 shapes in all, bold shapes, few small details.`, options);
    } catch (error) {
      await task.emit("cut.done", { jobId, error: `The model didn't answer (${(error as Error).message.slice(0, 120)}). Try again.` });
    }
    void first;
  }
}

async function cutJob(task: T, jobId: string, prompt: string, options: CutOptions & { check?: boolean }) {
  task.progress(`Cutting ${prompt}…`);
  const id = `${slug(prompt)}-${Math.random().toString(36).slice(2, 6)}`;
  const r = await cutPiece(completer(task), prompt, id, "default", options);
  if (!r.ok) return void (await task.emit("cut.done", { jobId, error: r.errors.slice(0, 3).join("; ") }));
  let asset = r.asset;
  let checker = "";
  if (options.check !== false) {
    await task.emit("job.status", { jobId, status: "checking" });
    task.progress("Checking it…");
    const out = await checked(task, prompt, asset, async (reason) => {
      const again = await cutPiece(completer(task), `${prompt}. Last time: ${reason}`, id, "default", options);
      return again.ok ? again.asset : undefined;
    });
    asset = out.asset;
    checker = out.checker;
  }
  await task.emit("cut.done", { jobId, asset: { ...asset, source: "generated" }, checker } as never);
}

const BACKGROUND_SYSTEM = `You change the background of a paper-cut holiday picture. You may only: set the background paper, add library pieces, and recolour backdrop pieces (hills, snow, stars, sky). Never touch the person's other pieces.
Answer with one JSON object: {"ops": [...], "say": "one short sentence"}. Ops:
{"op":"setBackground","paper":"<paper>"}
{"op":"add","piece":{"id":"<new-id>","assetId":"<library id>","layer":<0-4>,"x":<n>,"y":<n>,"scale":<n>,"rot":0,"flipX":false,"recolour":[],"locked":false}}  (scale = height ÷ 200 for most pieces)
{"op":"recolour","id":"<backdrop piece id>","from":"<paper>","to":"<paper>"}
Papers (use only these names; for "pink" use rose or blush, for "purple" plum, for "orange" tangerine): ${PAPERS.join(", ")}.
Library:
${CATALOG}`;

/** Fix one piece's pins in order (each sees the last one's result); emits pin.done / pin.failed. */
export async function runPins(task: T, pinIds: string[]) {
  for (const pinId of pinIds) {
    const state = task.state().app;
    const pin = state.pins.find((p) => p.id === pinId);
    if (!pin) continue;
    await task.emit("pin.status", { pinId, status: "cutting" });
    try {
      if (!pin.pieceId) await backgroundPin(task, state, pin);
      else await piecePin(task, state, pin);
    } catch (error) {
      await task.emit("pin.failed", { pinId, error: (error as Error).message.slice(0, 300) });
    }
  }
}

async function piecePin(task: T, state: AppState, pin: Pin) {
  const piece = state.project.pieces.find((p) => p.id === pin.pieceId);
  if (!piece) throw new Error("That piece is gone.");
  if (piece.locked) throw new Error("That piece is locked.");
  const asset = assetIn(state, piece.assetId);
  if (!asset) throw new Error("That piece's shape is missing.");
  // The pin's point, in the asset's own units (for the model's reference).
  const [ax, ay] = asset.anchor;
  const local: [number, number] = [ax + (pin.at[0] - piece.x) / piece.scale / (piece.flipX ? -1 : 1), ay + (pin.at[1] - piece.y) / piece.scale];
  const newIdFor = () => `${asset.id.replace(/-fix\w*$/, "")}-fix${Math.random().toString(36).slice(2, 6)}`;
  let result: Asset;
  let asked: string;
  if (pin.part) {
    const names = relatedParts(asset, pin.part);
    task.progress(`Re-cutting the ${names.join(" and ")}…`);
    const r = await recutParts(completer(task), asset, names, pin.note, local);
    if (!r.ok) throw new Error(r.errors.slice(0, 2).join("; "));
    result = { ...r.asset, id: newIdFor(), derivedFrom: asset.id, source: "generated" };
    asked = `${asset.name}, with this change to the ${names.join(" and ")}: ${pin.note}`;
    await task.emit("pin.status", { pinId: pin.id, status: "checking" });
    const out = await checked(task, asked, result, async (reason) => {
      const again = await recutParts(completer(task), asset, names, pin.note, local, "default", `A first try didn't work: ${reason}`);
      return again.ok ? { ...again.asset, id: result.id, derivedFrom: asset.id, source: "generated" } : undefined;
    });
    await task.emit("pin.done", { pinId: pin.id, asset: out.asset, checker: out.checker } as never);
    return;
  }
  task.progress(`Re-cutting the ${asset.name.toLowerCase()}…`);
  const r = await cutPiece(completer(task), pin.note, newIdFor(), "default", { revise: asset });
  if (!r.ok) throw new Error(r.errors.slice(0, 2).join("; "));
  result = { ...r.asset, derivedFrom: asset.id, source: "generated" };
  asked = `${asset.name}, changed: ${pin.note}`;
  await task.emit("pin.status", { pinId: pin.id, status: "checking" });
  const out = await checked(task, asked, result, async (reason) => {
    const again = await cutPiece(completer(task), `${pin.note}. A first try didn't work: ${reason}`, result.id, "default", { revise: asset });
    return again.ok ? { ...again.asset, derivedFrom: asset.id, source: "generated" } : undefined;
  });
  await task.emit("pin.done", { pinId: pin.id, asset: out.asset, checker: out.checker } as never);
}

async function backgroundPin(task: T, state: AppState, pin: Pin) {
  task.progress("Changing the background…");
  const reply = await task.complete("default", [
    { role: "system", content: BACKGROUND_SYSTEM },
    { role: "user", content: `${projectSummary(state)}\n\nThe person pinned the background at (${Math.round(pin.at[0])}, ${Math.round(pin.at[1])}) and wrote: "${pin.note}"` },
  ]);
  const o = extractJson(reply.text) as { ops?: Op[]; say?: string };
  const ops = (o.ops ?? []).map((op) => (op.op === "add" ? { ...op, piece: { ...op.piece, id: newId(op.piece.assetId ?? "piece") } } : op));
  if (!ops.length) throw new Error(o.say || "Nothing to change.");
  const why = outOfScope(state, pin, ops);
  if (why) throw new Error(`Refused: ${why}.`);
  await task.emit("pin.done", { pinId: pin.id, ops, checker: o.say ?? "" } as never);
}

type Found = { outline: Outline; eyes?: [number, number] | undefined; nose?: [number, number] | undefined };

/** Cut a head out of an upright photo: the model checks its own line on a
 * close-up and marks the eyes, then the head is set level by them. */
async function cutHead(task: T, photo: Photo, who: string, found: Found, note = ""): Promise<Head> {
  let { outline, eyes, nose } = found;
  let tilt = 0;
  try {
    const proof = await outlineProof(photo.bytes, photo.mime, outline);
    const fix = await task.complete("default", [
      { role: "system", content: OUTLINE_CHECK },
      { role: "user", content: [{ type: "text", text: `The head of: ${who}. Current line: ${JSON.stringify(proof.local.map((p) => p.map((n) => Number(n.toFixed(3)))))}${note ? `\nWhat the person said was wrong with the last cut: "${note}"` : ""}` }, { type: "image_url", image_url: { url: proof.url } }] },
    ] as never);
    const o = extractJson(fix.text) as Record<string, unknown>;
    const line = parseOutline(o.outline);
    if (line) outline = line.map(proof.back);
    const [l, r, n] = [o.left_eye, o.right_eye, o.nose].map(parsePoint).map((p) => p && proof.back(p));
    if (n) nose = n;
    if (l && r) {
      eyes = [(l[0] + r[0]) / 2, (l[1] + r[1]) / 2];
      const { width: W, height: H } = imageSize(photo.bytes);
      tilt = lean([l[0] * W, l[1] * H], [r[0] * W, r[1] * H]);
    }
  } catch {
    // Keep the first line.
  }
  const cut = await cutFace(photo.bytes, photo.mime, outline);
  const head: Head = { url: cut.url, aspect: cut.aspect, eyes: eyes ? cut.map(eyes) : [0.5, 0.42], ...(nose ? { nose: cut.map(nose) } : {}) };
  // A small lean is character; more than that looks like a mistake on a card.
  return Math.abs(tilt) > 7 ? turnHead(head, -tilt) : head;
}

/** Cut one face again from its photo; emits face.cut. */
export async function runFace(task: T, filesRoot: string, job: { piece: string; face: string; path: string; who: string; note: string }) {
  task.progress(`Cutting out ${job.who}'s face again…`);
  try {
    await waitForFile(filesRoot, job.path);
    const photo = await loadPhoto(filesRoot, job.path);
    const reply = await task.complete("default", [
      { role: "system", content: FINDER_SYSTEM },
      { role: "user", content: [{ type: "text", text: `Find the face of: ${job.who}.` }, { type: "image_url", image_url: { url: dataUrl(photo) } }] },
    ] as never);
    const o = extractJson(reply.text) as Record<string, unknown>;
    const outline = parseOutline(o.outline);
    if (!outline) throw new Error(`I couldn't find ${job.who} in ${job.path}.`);
    const head = await cutHead(task, photo, job.who, { outline, eyes: parsePoint(o.eyes), nose: parsePoint(o.nose) }, job.note);
    await task.emit("face.cut", { piece: job.piece, face: job.face, head: JSON.stringify(head) });
  } catch (error) {
    await task.emit("face.cut", { piece: job.piece, face: job.face, error: (error as Error).message.slice(0, 200) });
  }
}

/** Read a photo into character sheets; emits cast.read. */
export async function runReader(task: T, filesRoot: string, paths: string[], words: string) {
  task.progress(paths.length > 1 ? "Looking at your photos…" : "Looking at your photo…");
  try {
    for (const p of paths) await waitForFile(filesRoot, p);
    const images = await Promise.all(paths.map(async (p) => ({ type: "image_url", image_url: { url: dataUrl(await loadPhoto(filesRoot, p)) } })));
    const ask = `Who is in ${paths.length > 1 ? "these pictures" : "this picture"}, and is any of them a reference for how something should look?${words ? ` The person wrote: "${words}"` : ""}`;
    const reply = await task.complete("default", [
      { role: "system", content: READER_SYSTEM },
      { role: "user", content: [{ type: "text", text: ask }, ...images] },
    ] as never);
    const sheets = parseSheets(reply.text);
    let refs: { path: string; looks: string }[] = [];
    try {
      refs = parseReferences(reply.text).flatMap((r) => (paths[r.photo - 1] ? [{ path: paths[r.photo - 1]!, looks: r.looks }] : []));
    } catch {
      // No references.
    }
    // Cut each face out of its photo now; the faces travel apart from the list.
    const faces: (string | null)[] = [];
    for (const sheet of sheets) {
      const path = paths[(sheet.photo ?? 1) - 1];
      if ((!sheet.face && !sheet.outline) || !path) {
        faces.push(null);
        continue;
      }
      task.progress(`Cutting out ${sheet.label}'s face…`);
      try {
        const photo = await loadPhoto(filesRoot, path);
        if (sheet.outline) faces.push(JSON.stringify(await cutHead(task, photo, sheet.label, { outline: sheet.outline, eyes: sheet.eyes, nose: sheet.nose })));
        else if (sheet.face) faces.push(JSON.stringify({ url: await cropFace(photo.bytes, photo.mime, sheet.face), aspect: 180 / 216, eyes: [0.5, 0.45] }));
        else faces.push(null);
      } catch {
        faces.push(null);
      }
    }
    for (const sheet of sheets) {
      const from = paths[(sheet.photo ?? 1) - 1];
      if (from) sheet.from = from;
    }
    await task.emit("cast.read", { sheets, refs, photo: paths.join(", ") } as never);
    for (const [i, url] of faces.entries()) if (url) await task.emit("cast.face", { index: i, url });
  } catch (error) {
    await task.emit("cast.read", { error: (error as Error).message.slice(0, 200), photo: paths.join(", ") });
  }
}

const WRITER_SYSTEM = `You write the message inside a holiday card. Write three different short messages (one to three sentences each, at most 160 characters) in the tone asked for, about the picture on the front. Plain warm words, no clichés like "magical" or "joyous tidings", no emoji, no sign-off name. Answer with one JSON object: {"options": ["…", "…", "…"]}`;

/** Draft three inside messages on the fast lane; emits card.suggested. */
export async function runWriter(task: T, tone: string, about: string) {
  task.progress("Writing three messages…");
  try {
    const reply = await task.complete("fast", [
      { role: "system", content: WRITER_SYSTEM },
      { role: "user", content: `Tone: ${tone}.${about ? ` The sender says: ${about}.` : ""}\nThe front of the card:\n${projectSummary(task.state().app)}` },
    ]);
    const o = extractJson(reply.text) as { options?: unknown[] };
    const options = (o.options ?? []).filter((x): x is string => typeof x === "string").map((x) => x.trim().slice(0, 240)).slice(0, 3);
    await task.emit("card.suggested", { options });
  } catch (error) {
    await task.emit("card.suggested", { options: [], error: (error as Error).message.slice(0, 120) });
  }
}

const TIDY_SYSTEM = `You are the art director of a layered paper-cut holiday card. You see the card as it is now and the list of its pieces. Improve the layout so it reads well, without changing what's in it:
- Use the whole card top to bottom: sky things in the top third, the setting in the middle, the subjects big in the lower half. No large empty band, nothing crammed at an edge or cut off by it.
- Each subject gets its own space: nothing hides another subject or the main building; spread them across the width.
- Things that sit on others touch them (a star on a tree's tip, a wreath on a door); everything stands on the ground. Look hard for anything floating in the sky that should stand (a tree, a house, a person): move it down onto the ground, or remove it if there's no room.
- Keep backdrops (hills, snow, sky) spanning the width.
You may only move, resize and re-layer pieces. Answer with one JSON object: {"ops": [...], "why": "one short sentence"}, where each op is
{"op":"transform","id":"…","x":n,"y":n,"scale":n} (any of x, y, scale), {"op":"setLayer","id":"…","layer":0-4} or {"op":"reorder","id":"…","to":"front|back"} or {"op":"remove","id":"…"} (only for a piece that's floating with no place to go; never a person, pet or doll).
If the layout is already good, answer {"ops": [], "why": "…"}.`;

/** Look at the finished picture and fix its layout; emits tidy.done. */
export async function runTidy(task: T) {
  task.progress("Tidying the layout…");
  const app = task.state().app;
  try {
    const png = (await render(exportSvg(app.project, (id) => assetIn(app, id)), { width: 560 })).png;
    const url = `data:image/png;base64,${Buffer.from(png).toString("base64")}`;
    const reply = await task.complete("default", [
      { role: "system", content: TIDY_SYSTEM },
      { role: "user", content: [{ type: "text", text: projectSummary(app) }, { type: "image_url", image_url: { url } }] },
    ] as never);
    const o = extractJson(reply.text) as { ops?: Op[]; why?: string };
    const ops = (o.ops ?? []).filter((op) => op.op === "transform" || op.op === "setLayer" || op.op === "reorder"
      || (op.op === "remove" && !op.id.startsWith("doll-")));
    await task.emit("tidy.done", { ops, why: o.why ?? "" } as never);
  } catch (error) {
    await task.emit("tidy.done", { ops: [], why: `(not tidied: ${(error as Error).message.slice(0, 80)})` });
  }
}
