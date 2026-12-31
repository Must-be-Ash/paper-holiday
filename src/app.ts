// Paper Holiday as a scene-loop app. Code owns the picture; the model is
// called only to cut pieces, fix pins, read photos and talk.
//
// State lives in `app` state, saved under STATE_ROOT. On Agency each chat has
// its own sandbox and STATE_ROOT is chat-scoped, so `app` is "this chat's
// picture" and survives a restart; there is no cross-chat memory.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { sceneApp } from "@5d-tech/scene-loop";
import { Type } from "typebox";
import { LIBRARY_PROMPTS } from "../library/prompts.ts";
import { STARTER_BY_ID } from "../library/starter/index.ts";
import scene from "../scene/dist/index.html" with { type: "text" };
import {
  type AppState, assetIn, commit, fresh, type Job, newId, OK, outOfScope, type Pin, type Result,
  remember, replaceProject, sheetOf, type SpikeRow, UNDO_LIMIT, VERSION_LIMIT,
} from "./agent/state.ts";
import { projectSummary, TURN_SYSTEM } from "./agent/turn.ts";
import { attachedImages, dollPlaces, dollPrompt, kindOf, type Sheet, wordsWith, figurePrompt, isFigure, isPerson, waitForFile } from "./agent/people.ts";
import { type ExportKind, runExport } from "./agent/exporter.ts";
import { assembleDoll, faceForPiece, gearFor, gearOf, type Head, refitHead } from "./agent/rig.ts";
import { turnHead } from "./agent/faces.ts";
import { see } from "./agent/look.ts";
import { dataUrl, loadPhoto, uploads } from "./agent/photos.ts";
import { editParts, type PartEdit } from "./doc/part-edits.ts";
import { runCut, runFace, runPins, runReader, runWriter } from "./agent/work.ts";
import { arrange } from "./doc/layout.ts";
import { checkPiece, type CompleteAny } from "./cutter/check.ts";
import { exportSvg } from "./export/picture.ts";
import { render } from "./paper/raster.ts";
import { type Complete, cutPiece } from "./cutter/cut.ts";
import { recutPart } from "./cutter/part.ts";
import { FORMATS, isFormat } from "./doc/formats.ts";
import { type Op, OpError } from "./doc/ops.ts";
import { blankCard } from "./doc/starter-card.ts";
import { TEMPLATE_BY_ID } from "./doc/templates.ts";
import type { Piece } from "./doc/types.ts";
import { boxOf, STYLES } from "./paper/render.ts";
import type { Asset } from "./paper/types.ts";

export { type AppState, commit, fresh, opContext, type SpikeRow, type Version } from "./agent/state.ts";

const HTML = String(scene);

export type AppOptions = {
  stateFile?: string;
  /** Where the chat's session files are (uploads arrive under uploads/). */
  filesRoot?: string;
};

const load = (file: string | undefined): AppState => {
  if (!file || !existsSync(file)) return fresh();
  try {
    const saved = JSON.parse(readFileSync(file, "utf8")) as Partial<AppState> & { locksFixed?: boolean };
    if (!saved.project) return fresh();
    // Earlier versions let the agent lock the paper dolls: undo that once.
    if (!saved.locksFixed) for (const p of saved.project.pieces) if (p.id.startsWith("doll-")) p.locked = false;
    return { ...fresh(), ...saved, locksFixed: true } as AppState;
  } catch {
    return fresh();
  }
};

/** One placement in a composed picture: a library piece or a new cut. */
const Placement = Type.Object({
  library: Type.Optional(Type.String({ description: "A library id." })),
  cut: Type.Optional(Type.String({ description: "A description of a new piece to cut, when the library has nothing that fits." })),
  layer: Type.Integer({ minimum: 0, maximum: 4 }),
  x: Type.Number(),
  y: Type.Number(),
  height: Type.Number({ minimum: 10, description: "Height in canvas units." }),
  flipX: Type.Optional(Type.Boolean()),
  more: Type.Optional(Type.Array(Type.Object({
    x: Type.Number(), y: Type.Number(), layer: Type.Optional(Type.Integer({ minimum: 0, maximum: 4 })),
    height: Type.Optional(Type.Number({ minimum: 10 })), flipX: Type.Optional(Type.Boolean()),
  }), { maxItems: 8, description: "More copies of this piece elsewhere (a row of houses, several lanterns)." })),
});

const JUDGE_SYSTEM = `You grade a paper-cut holiday picture against what the person asked for. Be strict and fair. Score each from 1 to 5:
- look: does it look like a well-made layered paper-cut card (composition, balance, colour, nothing broken or floating oddly)?
- clarity: does every piece read clearly as what it's meant to be?
- match: does it contain what was asked for, arranged sensibly?
Answer with one JSON object: {"look": n, "clarity": n, "match": n, "worst": "the single biggest problem, one sentence"}`;

/** Marks a turn that code wrote and the custom turn says word for word. */
const SAY = "\u2063📎 ";

const pinOf = (app: AppState, id: string) => app.pins.find((p) => p.id === id);
const jobOf = (app: AppState, id: string) => app.jobs.find((j) => j.id === id);
const MAX_JOBS = 40;

/** The card-around-the-dolls turn that's still allowed to run. Anything the
 * person says or does in chat after it was scheduled cancels it: their newest
 * words win, and an old plan never overwrites a newer picture. */
const CAST_TURN = "\u2063cast:";
let castTurn: string | undefined;
/** The person said something after sending photos: they've taken over. */
let castMovedOn = false;

/** A check turn: the agent looks at what its background cuts did. */
const CHECK_TURN = "\u2063check:";
let checkToken: string | undefined;
/** Checks since the person last spoke: two are enough. */
let checks = 0;
/** The state, for a turn's pictures (a turn itself isn't given it). */
let current: AppState | undefined;
const MAX_STEPS = 16;
/** Tools (as the model calls them) that change the picture at once. */
const CHANGES = new Set(["edit", "parts_edit", "face_fix", "compose", "arrange", "undo", "pin_undo", "project_startOver"]);

const selectedText = (s: AppState["selected"] | null) =>
  !s ? "The person has nothing selected." : s.piece === "background" ? "The person has the background selected." : `The person has selected ${s.piece}${s.part ? `, its part "${s.part}"` : ""}.`;

type Block = { type: string };
const hasPicture = (m: unknown) => {
  const c = (m as { content?: unknown }).content;
  return Array.isArray(c) && (c as Block[]).some((b) => b.type === "image_url");
};
const withoutPictures = <T>(m: T): T => (!hasPicture(m) ? m : { ...m, content: [
  ...(m as { content: Block[] }).content.filter((b) => b.type !== "image_url"),
  { type: "text", text: "(You can't see pictures with this model. Work from the description, and tell the person you couldn't check it by eye.)" },
] });

/** One picture for the model, with a line saying what it is. */
async function picture(app: AppState, says: string, piece?: string): Promise<unknown[]> {
  if (piece && !app.project.pieces.some((p) => p.id === piece)) return [];
  try {
    return [{ type: "text", text: says }, { type: "image_url", image_url: { url: await see(app, piece) } }];
  } catch (error) {
    return [{ type: "text", text: `(The picture couldn't be shown: ${(error as Error).message.slice(0, 120)})` }];
  }
}

/** What goes with the person's words: the picture, what they have selected, and what they attached. */
async function pictures(app: AppState, attached: string[], filesRoot: string | undefined) {
  const parts: unknown[] = await picture(app, "The picture as it is now:");
  if (app.selected && app.selected.piece !== "background") parts.push(...(await picture(app, `What the person has selected (${app.selected.piece}), close up:`, app.selected.piece)));
  for (const path of filesRoot ? attached.slice(0, 6) : []) parts.push(...(await attachment(filesRoot!, path)));
  return parts;
}

async function attachment(filesRoot: string, path: string): Promise<unknown[]> {
  try {
    await waitForFile(filesRoot, path);
    return [{ type: "text", text: `The person attached ${path}:` }, { type: "image_url", image_url: { url: dataUrl(await loadPhoto(filesRoot, path, 1200)) } }];
  } catch (error) {
    return [{ type: "text", text: `(${path} couldn't be opened: ${(error as Error).message.slice(0, 120)})` }];
  }
}

/** Change one piece's drawing as one undoable step. */
function changePiece(app: AppState, id: string, change: (asset: Asset, id: string) => Asset): Result {
  const piece = app.project.pieces.find((p) => p.id === id);
  const asset = piece && assetIn(app, piece.assetId);
  if (!piece || !asset) return { ok: false, error: `There's no piece "${id}".` };
  if (piece.locked) return { ok: false, error: "That piece is locked." };
  const next = `${asset.id.replace(/-fix\w*$/, "")}-fix${Math.random().toString(36).slice(2, 6)}`;
  try {
    app.assets[next] = change(asset, next);
  } catch (error) {
    if (error instanceof OpError) return { ok: false, error: error.message };
    throw error;
  }
  return commit(app, [{ op: "replaceAsset", id, assetId: next, keepRecolour: true }]);
}

const readHead = (raw: string | undefined): Head | undefined => {
  try {
    return raw ? (JSON.parse(raw) as Head) : undefined;
  } catch {
    return undefined;
  }
};

/** A head known only by its picture: its shape from the doll, its eyes guessed. */
function plainHead(url: string, doll: Asset): Head {
  const b = boxOf(doll.parts.filter((p) => p.name === "head").map((p) => ({ ...p, matrix: undefined }) as never));
  return { url, aspect: b.w / b.h, eyes: [0.5, 0.35] };
}

/** The doll's next costume gets this version of the face. */
function keepFace(app: AppState, piece: string, face: string, head: Head) {
  app.faces = { ...(app.faces ?? {}), [face]: JSON.stringify(head) };
  app.dollFaces = { ...(app.dollFaces ?? {}), [piece]: face };
}

/** Once everything the agent asked for has landed, it looks at the result, and
 * fixes it or says it's done. Skipped when the person has spoken since. */
function checkWork(app: AppState, loop: LoopLike, what: string) {
  if (app.jobs.some((j) => j.ask && (j.status === "cutting" || j.status === "checking"))) return;
  for (const j of app.jobs) delete j.ask;
  if (checks >= 2) return;
  checks++;
  checkToken = newId("check");
  loop.turn(`${CHECK_TURN}${checkToken}\u2063${what} Look at the picture against what the person last asked: "${(app.asks ?? []).at(-1) ?? "a card"}". If something is clearly wrong (their request isn't met, a face is tilted or badly placed, a piece is broken, hidden or floating), fix it now with your tools. When it's right, say so in one short sentence. Don't start over and don't change what they didn't ask about.`);
}

export const createApp = (options: AppOptions = {}) =>
  sceneApp({
    title: "Paper Holiday",
    description: "Holiday cards cut from paper, made with the agent.",
    html: HTML,
    state: {
      app: {
        load: () => load(options.stateFile),
        save: (app: AppState) => {
          const file = options.stateFile;
          if (!file) return;
          mkdirSync(dirname(file), { recursive: true });
          writeFileSync(file, JSON.stringify(app));
        },
      },
    },
    views: {
      project: { of: ({ app }) => app.project },
      /** What the model reads about the picture: compact, with part names. */
      picture: { of: ({ app }) => projectSummary(app), model: true },
      selected: { of: ({ app }) => app.selected ?? null, model: (v) => selectedText(v as AppState["selected"] | null) },
      history: {
        of: ({ app }) => ({
          canUndo: app.undo.length > 0,
          canRedo: app.redo.length > 0,
          versions: app.versions.map((v) => ({ id: v.id, name: v.name, at: v.at })),
        }),
      },
      pins: {
        of: ({ app }) => app.pins,
        model: (value) => {
          const pins = value as unknown as Pin[];
          return pins.length ? pins.map((p) => `pin ${p.n} on ${p.pieceId ?? "background"}${p.part ? ` › ${p.part}` : ""}: "${p.note}" (${p.status})`).join("\n") : "No pins.";
        },
      },
      jobs: {
        of: ({ app }) => app.jobs.slice(-12),
        model: (value) => (value as unknown as Job[]).filter((j) => j.status !== "done").map((j) => `${j.label}: ${j.status}`).join("\n") || "No cuts running.",
      },
      cast: { of: ({ app }) => app.cast ?? null },
      tidying: { of: ({ app }) => Boolean(app.tidying) },
      suggestions: { of: ({ app }) => app.suggestions ?? null },
      version: { family: true, of: ({ app }) => Object.fromEntries(app.versions.map((v) => [v.id, v])) },
      /** This chat's generated assets (shelf and fixed pieces), one slot each. */
      asset: { family: true, of: ({ app }) => app.assets },
    },
    events: (on) => ({
      // ---------- editing ----------
      edit: on({
        description: "Changes the picture with one or more ops, as one undoable step. Ops: transform {id,x?,y?,scale?,rot?,flipX?}, reorder {id,to: front|back|forward|backward}, setLayer {id,layer}, recolour {id,part?,from,to}, remove {id}, duplicate {id,newId}, lock {id,locked}, setBackground {paper}, setStyle {style}, setFormat {format}, setCardText {text}, setSnow {on} (falling snow over the card), setMotion {id, kind: none|bob|sway|wiggle, amount?}.",
        args: Type.Object({ ops: Type.Array(Type.Any(), { minItems: 1, maxItems: 50 }) }),
        // Locking is the person's alone (the "lock" event): the model's edits never lock.
        run: ({ args, app }) => commit(app, (args.ops as Op[]).filter((op) => op.op !== "lock")),
      }),
      lock: on({
        args: Type.Object({ id: Type.String(), locked: Type.Boolean() }),
        run: ({ args, app }) => commit(app, [{ op: "lock", id: args.id, locked: args.locked }]),
      }),
      select: on({
        description: "What the person has selected in the picture (a piece, one of its parts, or the background).",
        args: Type.Object({ piece: Type.Union([Type.String(), Type.Null()]), part: Type.Optional(Type.Union([Type.String(), Type.Null()])) }),
        run: ({ args, app }) => {
          if (args.piece) app.selected = { piece: args.piece, ...(args.part ? { part: args.part } : {}) };
          else delete app.selected;
        },
      }),
      look: on({
        description: "Shows you one piece close up, alone, as it looks now (or the whole picture without a piece). With photo, shows a photo or screenshot the person attached earlier: use it to find which photo someone came from.",
        args: Type.Object({ piece: Type.Optional(Type.String()), photo: Type.Optional(Type.String()) }),
        run: ({ args, app }): Result => args.photo ? (uploads(options.filesRoot).includes(args.photo) ? OK : { ok: false, error: `There's no photo "${args.photo}".` }) : (!args.piece || app.project.pieces.some((p) => p.id === args.piece) ? OK : { ok: false, error: `There's no piece "${args.piece}".` }),
      }),
      "piece.read": on({
        description: "The parts of one piece, back to front: each part's box and its shapes as SVG paths, in the piece's own units (x right, y down). Read it before drawing or moving parts exactly.",
        args: Type.Object({ piece: Type.String(), parts: Type.Optional(Type.Array(Type.String(), { description: "Only these parts." })) }),
        run: ({ args, app }) => {
          const piece = app.project.pieces.find((p) => p.id === args.piece);
          const asset = piece && assetIn(app, piece.assetId);
          if (!asset) return { ok: false, error: `There's no piece "${args.piece}".` };
          const wanted = asset.parts.filter((p) => !args.parts?.length || args.parts.includes(p.name));
          const round = (n: number) => Math.round(n * 10) / 10;
          const box = (p: (typeof wanted)[number]) => { const b = boxOf([p]); return [b.x0, b.y0, b.x1, b.y1].map(round); };
          const full = wanted.map((p) => ({ part: p.name, box: box(p), ...(asset.photos?.[p.name] ? { photo: true } : { shapes: p.shapes }), ...(p.matrix ? { matrix: p.matrix.map(round) } : {}) }));
          // A whole busy piece is too long to read at once: boxes first, then shapes by part.
          const short = JSON.stringify(full).length > 14000;
          return { ok: true, units: `1 unit = ${round(piece.scale)} canvas units`, parts: short ? wanted.map((p) => ({ part: p.name, box: box(p), shapes: `${p.shapes.length} (ask for this part by name)` })) : full } as never;
        },
      }),
      "parts.edit": on({
        description: `Changes parts inside one piece, exactly and at once, as one undoable step. Nothing else changes. Each edit names a part and does one or more of: remove; move [right, down] in the piece's own units; turn (degrees clockwise, about its middle); resize (1.2 = bigger); paper (one colour for the part); shapes (draw it again, or draw a new part: closed SVG paths with absolute commands, each with a paper); order front|back, or above/below another part. A part named twice changes together.`,
        args: Type.Object({
          piece: Type.String(),
          edits: Type.Array(Type.Object({
            part: Type.String(),
            with: Type.Optional(Type.Array(Type.String(), { description: "Other parts that move, turn and resize with it as one thing. Give every part of a hat, so it stays whole." })),
            remove: Type.Optional(Type.Boolean()),
            move: Type.Optional(Type.Array(Type.Number(), { minItems: 2, maxItems: 2 })),
            turn: Type.Optional(Type.Number()),
            resize: Type.Optional(Type.Number()),
            paper: Type.Optional(Type.String()),
            shapes: Type.Optional(Type.Array(Type.Object({ d: Type.String(), paper: Type.String() }))),
            order: Type.Optional(Type.Union([Type.Literal("front"), Type.Literal("back")])),
            above: Type.Optional(Type.String()),
            below: Type.Optional(Type.String()),
          }), { minItems: 1, maxItems: 30 }),
        }),
        run: ({ args, app }): Result => changePiece(app, args.piece, (asset, id) => editParts(asset, args.edits as PartEdit[], id)),
      }),
      "face.fix": on({
        description: "Fixes how a photo face sits on its doll, at once: turns the photo upright, mirrors it, resizes or moves it, and refits the headgear to it. Use it for a tilted, sideways, misplaced or wrong-sized face, and for a paper nose in the wrong place.",
        args: Type.Object({
          piece: Type.String(),
          turn: Type.Optional(Type.Number({ description: "Degrees CLOCKWISE to turn the face from how it looks now. A head lying with its forehead to the left and chin to the right needs 90; forehead to the right needs -90; upside down 180." })),
          flip: Type.Optional(Type.Boolean({ description: "Mirror it left to right." })),
          size: Type.Optional(Type.Number({ minimum: 0.3, maximum: 3, description: "1.2 = a fifth bigger." })),
          move: Type.Optional(Type.Array(Type.Number(), { minItems: 2, maxItems: 2, description: "Right and down, in the piece's own units (a doll is about 200 tall)." })),
          eyes: Type.Optional(Type.Array(Type.Number(), { minItems: 2, maxItems: 2, description: "Where the middle between the eyes is AFTER turning, as fractions of the face's width and height from its top left (usually about 0.5, 0.3). Headgear is placed by it." })),
          paperNose: Type.Optional(Type.Union([Type.Boolean(), Type.Array(Type.Number(), { minItems: 2, maxItems: 2 })], { description: "A reindeer's red paper nose: false takes it off; [x, y] puts it there AFTER turning, as fractions of the face's width and height from its top left." })),
          headgear: Type.Optional(Type.Union([Type.Literal("elf"), Type.Literal("reindeer"), Type.Literal("santa"), Type.Literal("none")])),
        }),
        run: async ({ args, app }): Promise<Result> => {
          const piece = app.project.pieces.find((p) => p.id === args.piece);
          const asset = piece && assetIn(app, piece.assetId);
          if (!piece || !asset) return { ok: false, error: `There's no piece "${args.piece}".` };
          if (piece.locked) return { ok: false, error: "That piece is locked." };
          if (!asset.photoExact || !asset.photos?.head) return { ok: false, error: "That piece has no photo face." };
          const face = faceForPiece(app, piece, asset);
          const stored = face ? readHead(app.faces?.[face]) : undefined;
          let head: Head = stored?.url === asset.photos.head ? stored : plainHead(asset.photos.head, asset);
          if (args.turn || args.flip) head = await turnHead(head, args.turn ?? 0, Boolean(args.flip));
          if (args.eyes) head = { ...head, eyes: args.eyes as [number, number] };
          if (Array.isArray(args.paperNose)) head = { ...head, nose: args.paperNose as [number, number] };
          const hadNose = asset.parts.some((p) => p.name === "red-nose");
          const r = changePiece(app, piece.id, (doll, id) => ({
            ...refitHead(doll, head, {
              gear: args.headgear ?? gearOf(doll), nose: args.paperNose === undefined ? hadNose : args.paperNose !== false,
              ...(sheetOf(app, face)?.skin ? { skin: sheetOf(app, face)!.skin! } : {}),
              ...(args.size ? { size: args.size } : {}), ...(args.move ? { dx: args.move[0], dy: args.move[1] } : {}),
            }), id, derivedFrom: doll.id, source: "generated" as const,
          }));
          if (r.ok && face) keepFace(app, piece.id, face, head);
          return r;
        },
      }),
      "face.recut": on({
        description: "Cuts a doll's face out of their photo again (about 20 s), for a face cut out badly or the wrong face. Says what's wrong so the cut avoids it. It's set upright and put on the doll with its headgear.",
        args: Type.Object({
          piece: Type.String(),
          wrong: Type.String({ maxLength: 300, description: "What's wrong with the cut now." }),
          photo: Type.Optional(Type.String({ description: "The photo to cut it from (a path from 'Photos'); left out, the one they came from." })),
          who: Type.Optional(Type.String({ maxLength: 200, description: "Who to find in the photo, by how they look." })),
        }),
        run: ({ args, app }, loop): Result => {
          const piece = app.project.pieces.find((p) => p.id === args.piece);
          const asset = piece && assetIn(app, piece.assetId);
          if (!piece || !asset) return { ok: false, error: `There's no piece "${args.piece}".` };
          if (piece.locked) return { ok: false, error: "That piece is locked." };
          if (!asset.photoExact) return { ok: false, error: "That piece has no photo face." };
          const face = faceForPiece(app, piece, asset) ?? newId("who");
          const sheet = sheetOf(app, face);
          const path = args.photo ?? sheet?.from;
          const have = uploads(options.filesRoot);
          if (!options.filesRoot || !path || !have.includes(path)) return { ok: false, error: `Say which photo: ${have.join(", ") || "there are none in this chat"}.` };
          const root = options.filesRoot;
          const who = args.who ?? (sheet ? `${sheet.label} (${sheet.kind}: ${sheet.features.join(", ")})` : "the main face");
          loop.task("Cutting the face out again", (task) => runFace(task, root, { piece: piece.id, face, path, who, note: args.wrong }));
          return OK;
        },
      }),
      "face.cut": on({
        internal: true,
        args: Type.Object({ piece: Type.String(), face: Type.String(), head: Type.Optional(Type.String()), error: Type.Optional(Type.String()) }),
        run: ({ args, app }, loop) => {
          const head = readHead(args.head);
          const r: Result = !head ? { ok: false, error: args.error ?? "The face couldn't be cut." } : changePiece(app, args.piece, (doll, id) => ({
            ...refitHead(doll, head, { gear: gearOf(doll), nose: doll.parts.some((p) => p.name === "red-nose") }), id, derivedFrom: doll.id, source: "generated" as const,
          }));
          if (r.ok && head) keepFace(app, args.piece, args.face, head);
          checkWork(app, loop, r.ok ? `The new face cut is on ${args.piece}.` : `The new face cut for ${args.piece} failed: ${r.error}`);
        },
      }),
      "people.add": on({
        description: "Reads people or pets from photos the person attached and adds them to the card as dolls (about a minute). Only for real photos of someone they want added: never for a screenshot of the card, or for someone already in it.",
        args: Type.Object({ photos: Type.Array(Type.String(), { minItems: 1, maxItems: 6 }), about: Type.String({ maxLength: 400, description: "Who to add and what they should be, in the person's words." }) }),
        run: ({ args, app }, loop): Result => {
          const have = uploads(options.filesRoot);
          const wrong = args.photos.find((p) => !have.includes(p));
          if (!options.filesRoot || wrong) return { ok: false, error: `There's no photo "${wrong}". The photos are: ${have.join(", ") || "none"}.` };
          const root = options.filesRoot;
          remember(app);
          castMovedOn = false;
          app.cast = { status: "reading", sheets: [], words: args.about, adding: true };
          loop.task("Reading your photo", (task) => runReader(task, root, args.photos, args.about));
          return OK;
        },
      }),
      arrange: on({
        description: "Fixes the layout in one step: sky at the top, the setting big and standing on the ground across the width, the people and pets large in the front row, small props at the sides. Use it whenever the person asks to fix, tidy or rearrange the layout, and after big changes.",
        run: ({ app }): Result => {
          const ops = arrange(app.project, (id) => assetIn(app, id));
          return ops.length ? commit(app, ops) : OK;
        },
      }),
      undo: on({
        description: "Undoes the last change to the picture.",
        run: ({ app }): Result => {
          const prev = app.undo.at(-1);
          if (!prev) return { ok: false, error: "Nothing to undo." };
          app.undo = app.undo.slice(0, -1);
          app.redo = [...app.redo, app.project].slice(-UNDO_LIMIT);
          app.project = prev;
          return OK;
        },
      }),
      redo: on({
        description: "Redoes the last undone change.",
        run: ({ app }): Result => {
          const next = app.redo.at(-1);
          if (!next) return { ok: false, error: "Nothing to redo." };
          app.redo = app.redo.slice(0, -1);
          app.undo = [...app.undo, app.project].slice(-UNDO_LIMIT);
          app.project = next;
          return OK;
        },
      }),
      describe: on({
        description: "The person describes the picture they want, in their words.",
        args: Type.Object({ text: Type.String({ minLength: 1, maxLength: 1000 }) }),
        run: ({ args }, loop) => {
          loop.turn(`Make this picture: ${args.text}`);
          return OK;
        },
      }),
      "project.startOver": on({
        description: "Starts a new card: the current one is kept in Versions first, cuts still running land on the shelf only, and the canvas becomes a plain night sky with snowy hills (or a template). Photo faces and the shelf stay. One undoable change.",
        args: Type.Object({ template: Type.Optional(Type.String()) }),
        run: ({ args, app }): Result => {
          const t = args.template ? TEMPLATE_BY_ID.get(args.template) : undefined;
          // Keep the finished card, unless it's already a saved version.
          const cur = JSON.stringify(app.project);
          if (app.project.pieces.length && !app.versions.some((v) => JSON.stringify(v.project) === cur)) {
            const id = `v${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
            app.versions = [...app.versions, { id, name: `Card ${app.versions.length + 1}`, at: new Date().toISOString(), project: app.project }].slice(-VERSION_LIMIT);
          }
          // Cuts still running belong to the old card: they go to the shelf only.
          for (const j of app.jobs) if (j.status === "cutting" || j.status === "checking") { delete j.place; delete j.more; delete j.replace; delete j.cast; delete j.group; }
          replaceProject(app, t ? t.build() : blankCard());
          app.pins = [];
          remember(app);
          delete app.cast;
          delete app.suggestions;
          // Only this message's ask belongs to the new card.
          app.asks = app.asks?.slice(-1);
          return OK;
        },
      }),
      "template.use": on({
        description: "Starts over from a ready-made template; one undoable change.",
        args: Type.Object({ id: Type.String() }),
        run: ({ args, app }): Result => {
          const t = TEMPLATE_BY_ID.get(args.id);
          if (!t) return { ok: false, error: "There's no such template." };
          replaceProject(app, t.build());
          return OK;
        },
      }),

      // ---------- composing and cutting ----------
      compose: on({
        description: "Builds or adds to the picture in one step: library pieces are placed now; {cut} pieces are cut in the background (about 30 s each) and appear where you placed them. Set clear to start from an empty picture (locked pieces stay).",
        args: Type.Object({
          pieces: Type.Array(Placement, { minItems: 1, maxItems: 30 }),
          clear: Type.Optional(Type.Boolean()),
          background: Type.Optional(Type.String()),
          style: Type.Optional(Type.String()),
          format: Type.Optional(Type.String()),
        }),
        run: ({ args, app, origin }, loop) => {
          const ops: Op[] = [];
          if (args.format && isFormat(args.format) && args.format !== app.project.format) ops.push({ op: "setFormat", format: args.format });
          // Clearing keeps locked pieces and the person's paper dolls.
          if (args.clear) for (const p of app.project.pieces) if (!p.locked && !p.id.startsWith("doll-")) ops.push({ op: "remove", id: p.id });
          if (args.background) ops.push({ op: "setBackground", paper: args.background });
          if (args.style && (STYLES as readonly string[]).includes(args.style)) ops.push({ op: "setStyle", style: args.style as (typeof STYLES)[number] });
          const cuts: { prompt: string; place: Omit<Piece, "assetId">; more: Omit<Piece, "assetId">[] }[] = [];
          const unknown: string[] = [];
          for (const p of args.pieces) {
            const base = { layer: p.layer, x: p.x, y: p.y, rot: 0, flipX: Boolean(p.flipX), recolour: [], locked: false };
            const lib = p.library ? STARTER_BY_ID.get(p.library) ?? app.assets[p.library] : undefined;
            if (lib) {
              const backdrop = lib.tags.includes("backdrop");
              // Backdrops always span the picture, whatever height was asked for.
              const W = FORMATS[(args.format && isFormat(args.format) ? args.format : app.project.format)].width;
              const scale = backdrop ? Math.max(p.height / lib.viewBox[3], (W * 1.05) / lib.viewBox[2]) : p.height / lib.viewBox[3];
              ops.push({ op: "add", piece: { ...base, id: newId(lib.id), assetId: lib.id, scale: Math.min(6, Math.max(0.08, scale)) } });
            } else if (p.cut) {
              const scaleOf = (h: number) => Math.min(6, Math.max(0.08, h / 200));
              const more = (p.more ?? []).map((m) => ({ ...base, id: newId("cut"), x: m.x, y: m.y, layer: m.layer ?? p.layer, flipX: Boolean(m.flipX), scale: scaleOf(m.height ?? p.height) }));
              cuts.push({ prompt: p.cut, place: { ...base, id: newId("cut"), scale: scaleOf(p.height) }, more });
            } else if (p.library) unknown.push(p.library);
            // Library pieces repeat directly.
            if (lib && p.more) for (const m of p.more) {
              const backdrop = lib.tags.includes("backdrop");
              ops.push({ op: "add", piece: { ...base, id: newId(lib.id), assetId: lib.id, x: m.x, y: m.y, layer: m.layer ?? p.layer, flipX: Boolean(m.flipX),
                scale: Math.min(6, Math.max(0.08, (m.height ?? p.height) / lib.viewBox[3])) } });
              void backdrop;
            }
          }
          const r = ops.length ? commit(app, ops) : OK;
          if (!r.ok) return r;
          const group = newId("compose");
          for (const c of cuts) startCut(app, loop, c.prompt, { place: c.place, ...(c.more.length ? { more: c.more } : {}), group, ...(origin === "tool" ? { ask: true } : {}) });
          if (!cuts.length && ops.some((o) => o.op === "add")) startTidy(app, loop);
          const notes = [`Placed ${ops.filter((o) => o.op === "add").length} pieces.`];
          if (cuts.length) notes.push(`Cutting ${cuts.length} new: ${cuts.map((c) => c.prompt).join("; ")}.`);
          if (unknown.length) notes.push(`Not in the library: ${unknown.join(", ")} (use cut).`);
          return notes.join(" ");
        },
      }),
      "cut.new": on({
        description: "Cuts a new piece in the background (about 30 s). It goes on this chat's shelf. With replace, it swaps that piece in place; with vary, it is made clearly different from that piece.",
        args: Type.Object({
          prompt: Type.String({ minLength: 2, maxLength: 400 }),
          replace: Type.Optional(Type.String()),
          vary: Type.Optional(Type.Boolean()),
          revise: Type.Optional(Type.Boolean({ description: "Change the replaced piece as the prompt says and keep everything else." })),
          face: Type.Optional(Type.String({ description: "Put this person's or pet's real photo face (an id from 'Photo faces') on the cut: then the prompt is only what they become (a costume, or a thing their face goes on)." })),
          reference: Type.Optional(Type.String({ description: "A reference picture's id (from 'Reference pictures'), or the path of a picture they attached: the cutter sees it and follows its look." })),
          as: Type.Optional(Type.Union([Type.Literal("costume"), Type.Literal("thing")], { description: "For a photo face: 'costume' when they wear it (clothes, a suit, a uniform: a body with their face on top); 'thing' when their face goes on a thing or creature itself (food, an object, a cookie, a planet)." })),
        }),
        run: async ({ args, app, origin }, loop): Promise<Record<string, string | boolean>> => {
          const ask = origin === "tool" ? { ask: true } : {};
          const piece = args.replace ? app.project.pieces.find((p) => p.id === args.replace) : undefined;
          if (args.replace && !piece) return { ok: false, error: `There's no piece "${args.replace}".` };
          if (piece?.locked) return { ok: false, error: "That piece is locked." };
          const current = piece ? assetIn(app, piece.assetId) : undefined;
          const ref = !args.reference ? undefined : app.refs?.find((r) => r.id === args.reference)
            ?? (uploads(options.filesRoot).includes(args.reference) ? { id: args.reference, path: args.reference, looks: "the attached picture" } : undefined);
          if (args.reference && !ref) return { ok: false, error: `There's no reference picture "${args.reference}".` };
          let reference: string | undefined;
          try {
            reference = ref && options.filesRoot ? dataUrl(await loadPhoto(options.filesRoot, ref.path, 1000)) : undefined;
          } catch {
            return { ok: false, error: "That reference picture isn't in the chat's files any more." };
          }
          const looks = ref ? `, looking like the reference: ${ref.looks}` : "";
          // A photo doll keeps its face: cut only a new costume body, and the
          // same cut-out face goes back on it.
          const face = args.face && app.faces?.[args.face] ? args.face : piece ? faceForPiece(app, piece, current) : undefined;
          if (args.face && !app.faces?.[args.face]) return { ok: false, error: `There's no photo face "${args.face}".` };
          if (face) {
            const sheet = sheetOf(app, face);
            const pet = sheet ? !isPerson(sheet.kind) : false;
            const place = piece ? undefined : dollPlaces([sheet ?? { id: face, kind: "adult" } as never], app.project.format)[0];
            const job = startCut(app, loop, figurePrompt(args.prompt + looks, pet, args.as ?? (/costume|outfit|suit|onesie|dressed|wearing/i.test(args.prompt) ? "costume" : "thing")), { ...(reference ? { reference } : {}), ...(piece ? { replace: piece.id } : { place: { ...place!, id: `doll-${face}-${Math.random().toString(36).slice(2, 6)}` } as never }), face, costume: args.prompt, label: args.prompt, ...ask });
            return { ok: true, jobId: job.id, note: "The photo face stays exactly as it is now; only the costume is new. To change the face itself use face_fix or face_recut. You'll be shown the result when it lands." };
          }
          const differentFrom = args.vary && !args.revise ? current : undefined;
          const revise = args.revise ? current : undefined;
          const job = startCut(app, loop, args.prompt + looks, { ...ask, ...(piece ? { replace: piece.id } : {}), ...(differentFrom ? { differentFrom } : {}), ...(revise ? { revise } : {}), ...(reference ? { reference } : {}) });
          return { ok: true, jobId: job.id };
        },
      }),
      "tidy.done": on({
        internal: true,
        args: Type.Object({ ops: Type.Array(Type.Any()), why: Type.String() }),
        run: ({ args, app }, loop) => {
          app.tidying = false;
          // Layout only, and never a locked piece; a bad op drops the whole tidy.
          const ops = (args.ops as Op[]).filter((op) => "id" in op && !app.project.pieces.find((p) => p.id === op.id)?.locked);
          if (!ops.length) return;
          const r = commit(app, ops);
          loop.note(r.ok ? `Tidied the layout: ${args.why}` : `Tidying didn't apply: ${r.error}`);
        },
      }),
      "job.status": on({
        internal: true,
        args: Type.Object({ jobId: Type.String(), status: Type.String() }),
        run: ({ args, app }) => {
          const job = jobOf(app, args.jobId);
          if (job) job.status = args.status as Job["status"];
        },
      }),
      "cut.done": on({
        internal: true,
        args: Type.Object({ jobId: Type.String(), asset: Type.Optional(Type.Any()), error: Type.Optional(Type.String()), checker: Type.Optional(Type.String()) }),
        run: ({ args, app }, loop) => {
          const job = jobOf(app, args.jobId);
          if (!job) return;
          if (!args.asset) {
            if (job.cast && app.cast?.status === "cutting" && !app.jobs.some((j) => j !== job && j.cast && (j.status === "cutting" || j.status === "checking")))
              castDone(app, loop);
            job.status = "failed";
            job.error = args.error ?? "The cut didn't work.";
            tidyWhenGroupDone(app, loop, job);
            loop.note(`Cutting "${job.label}" failed: ${job.error}`);
            if (job.ask) checkWork(app, loop, `Cutting "${job.label}" failed: ${job.error}`);
            return;
          }
          const asset = args.asset as Asset;
          app.assets[asset.id] = asset;
          job.assetId = asset.id;
          job.status = "done";
          if (job.face && app.faces?.[job.face]) {
            attachFace(app, asset.id, job.face, job.costume);
            const pid = job.replace ?? job.place?.id;
            if (pid) app.dollFaces = { ...(app.dollFaces ?? {}), [pid]: job.face };
          }
          // A newer cut for the same piece wins, whichever lands first.
          const newer = app.jobs.slice(app.jobs.indexOf(job) + 1).some((j) => j.replace === job.replace && j.status !== "failed");
          if (job.replace && !newer) {
            const r = commit(app, [{ op: "replaceAsset", id: job.replace, assetId: asset.id }]);
            if (!r.ok) job.error = r.error;
          } else if (job.place) {
            const r = commit(app, [job.place, ...(job.more ?? [])].map((place) => ({ op: "add" as const, piece: { ...place, assetId: asset.id } })));
            if (!r.ok) job.error = r.error;
          }
          loop.note(`Cut "${job.label}" is ready (${asset.name}).${args.checker ? ` ${args.checker}` : ""}`);
          if (job.cast && app.cast?.status === "cutting" && !app.jobs.some((j) => j.cast && (j.status === "cutting" || j.status === "checking")))
            castDone(app, loop);
          else tidyWhenGroupDone(app, loop, job);
          if (job.ask) checkWork(app, loop, "The cuts you asked for are in the picture.");
        },
      }),

      // ---------- pins ----------
      "pin.add": on({
        description: "Drops a pin with a note on a piece (and optionally one of its parts), or on the background (pieceId null).",
        args: Type.Object({
          pieceId: Type.Union([Type.String(), Type.Null()]),
          part: Type.Union([Type.String(), Type.Null()]),
          at: Type.Tuple([Type.Number(), Type.Number()]),
          note: Type.String({ minLength: 1, maxLength: 400 }),
        }),
        run: ({ args, app }): Record<string, string | number | boolean> => {
          const piece = args.pieceId ? app.project.pieces.find((p) => p.id === args.pieceId) : undefined;
          if (args.pieceId && !piece) return { ok: false, error: "That piece is gone." };
          if (piece?.locked) return { ok: false, error: "That piece is locked; unlock it to fix it." };
          if (piece && args.part && !assetIn(app, piece.assetId)?.parts.some((p) => p.name === args.part))
            return { ok: false, error: `That piece has no part "${args.part}".` };
          const n = Math.max(0, ...app.pins.map((p) => p.n)) + 1;
          const pin: Pin = { id: newId("pin"), n, pieceId: args.pieceId, part: args.part, at: args.at, note: args.note.trim(), status: "draft" };
          app.pins = [...app.pins, pin].slice(-30);
          return { ok: true, id: pin.id, n };
        },
      }),
      "pin.update": on({
        args: Type.Object({ id: Type.String(), note: Type.String({ minLength: 1, maxLength: 400 }) }),
        run: ({ args, app }): Result => {
          const pin = pinOf(app, args.id);
          if (!pin || pin.status !== "draft") return { ok: false, error: "Only a pin that isn't applied yet can change." };
          pin.note = args.note.trim();
          return OK;
        },
      }),
      "pin.remove": on({
        args: Type.Object({ id: Type.String() }),
        run: ({ args, app }): Result => {
          const pin = pinOf(app, args.id);
          if (pin && ["queued", "cutting", "checking"].includes(pin.status)) return { ok: false, error: "That pin is being worked on." };
          app.pins = app.pins.filter((p) => p.id !== args.id);
          return OK;
        },
      }),
      "pins.apply": on({
        description: "Works through every draft pin: pins on different pieces in parallel, pins on the same piece in order.",
        run: ({ app }, loop): Record<string, string | number | boolean> => {
          const drafts = app.pins.filter((p) => p.status === "draft");
          if (!drafts.length) return { ok: false, error: "There are no pins to apply." };
          for (const p of drafts) p.status = "queued";
          const groups = Map.groupBy(drafts, (p) => p.pieceId ?? `background:${p.id}`);
          for (const [, pins] of groups) {
            const label = pins[0]!.pieceId ? `Fixing ${pins.length > 1 ? `${pins.length} pins on ` : ""}${pins[0]!.pieceId}` : `Fixing the background (pin ${pins[0]!.n})`;
            loop.task(label, (task) => runPins(task, pins.map((p) => p.id)));
          }
          return { ok: true, applying: drafts.length };
        },
      }),
      "pin.status": on({
        internal: true,
        args: Type.Object({ pinId: Type.String(), status: Type.String() }),
        run: ({ args, app }) => {
          const pin = pinOf(app, args.pinId);
          if (pin) pin.status = args.status as Pin["status"];
        },
      }),
      "pin.failed": on({
        internal: true,
        args: Type.Object({ pinId: Type.String(), error: Type.String() }),
        run: ({ args, app }) => {
          const pin = pinOf(app, args.pinId);
          if (!pin) return;
          pin.status = "failed";
          pin.error = args.error;
        },
      }),
      "pin.done": on({
        internal: true,
        args: Type.Object({ pinId: Type.String(), asset: Type.Optional(Type.Any()), ops: Type.Optional(Type.Array(Type.Any())), checker: Type.Optional(Type.String()) }),
        run: ({ args, app }) => {
          const pin = pinOf(app, args.pinId);
          if (!pin) return undefined;
          const fail = (error: string): undefined => {
            pin.status = "failed";
            pin.error = error;
            return undefined;
          };
          let ops: Op[];
          if (args.asset) {
            const asset = args.asset as Asset;
            const piece = app.project.pieces.find((p) => p.id === pin.pieceId);
            if (!piece) return fail("That piece is gone.");
            app.assets[asset.id] = asset;
            pin.before = piece.assetId;
            pin.after = asset.id;
            ops = [{ op: "replaceAsset", id: piece.id, assetId: asset.id, keepRecolour: true }];
          } else ops = (args.ops ?? []) as Op[];
          // The scope guard: a fix may only change what its pin points at.
          const why = outOfScope(app, pin, ops);
          if (why) return fail(`Refused: ${why}.`);
          const r = commit(app, ops);
          if (!r.ok) return fail(r.error);
          pin.status = "ready";
          if (args.checker) pin.checker = args.checker;
          return undefined;
        },
      }),
      "pin.accept": on({
        args: Type.Object({ id: Type.String() }),
        run: ({ args, app }): Result => {
          const pin = pinOf(app, args.id);
          if (!pin || pin.status !== "ready") return { ok: false, error: "That pin isn't ready." };
          pin.status = "accepted";
          return OK;
        },
      }),
      "pin.undo": on({
        description: "Takes back a pin's fix.",
        args: Type.Object({ id: Type.String() }),
        run: ({ args, app }): Result => {
          const pin = pinOf(app, args.id);
          if (!pin || (pin.status !== "ready" && pin.status !== "accepted")) return { ok: false, error: "That pin has nothing to undo." };
          if (pin.pieceId && pin.before && pin.after) {
            const piece = app.project.pieces.find((p) => p.id === pin.pieceId);
            if (piece?.assetId !== pin.after) return { ok: false, error: "That piece has changed since; use undo instead." };
            const r = commit(app, [{ op: "replaceAsset", id: piece.id, assetId: pin.before, keepRecolour: true }]);
            if (!r.ok) return r;
          } else if (!pin.pieceId) {
            return { ok: false, error: "Use ↶ undo for a background fix." };
          }
          pin.status = "undone";
          return OK;
        },
      }),
      "pins.clear": on({
        description: "Removes finished pins (accepted, undone or failed).",
        run: ({ app }): Result => {
          app.pins = app.pins.filter((p) => !["accepted", "undone", "failed"].includes(p.status));
          return OK;
        },
      }),

      // ---------- put me in it ----------
      "cast.read": on({
        internal: true,
        args: Type.Object({ sheets: Type.Optional(Type.Array(Type.Any())), refs: Type.Optional(Type.Array(Type.Object({ path: Type.String(), looks: Type.String() }))), error: Type.Optional(Type.String()), photo: Type.Optional(Type.String()) }),
        run: ({ args, app }, loop) => {
          // Pictures with no one in them show how something should look.
          const refs = (args.refs ?? []).map((r) => ({ id: newId("ref"), ...r }));
          if (refs.length) app.refs = [...(app.refs ?? []), ...refs].slice(-6);
          if (refs.length && !args.sheets?.length && !args.error) {
            const words = app.cast?.words;
            const keep = app.cast?.sheets.length ? app.cast : undefined;
            if (keep) keep.status = "done";
            else delete app.cast;
            loop.turn(`The person sent ${refs.length > 1 ? "pictures" : "a picture"} to show how something should look: ${refs.map((r) => `${r.id} ("${r.looks}")`).join("; ")}. What they've asked for lately: "${words ?? ""}". Use it now: re-cut what it's for with cut_new, replace (and face and as, for a photo face), and reference set to its id. Say what you're re-cutting in one sentence.`);
            return;
          }
          if (args.error || !args.sheets) {
            app.cast = { status: "failed", sheets: [], error: args.error ?? "I couldn't read that photo." };
            loop.note(`Reading the photo failed: ${app.cast.error}`);
            return;
          }
          const found = (args.sheets as Omit<Sheet, "id">[]).map((s) => ({ ...s, id: newId("who") }));
          const sheets = [...(app.cast?.sheets ?? []), ...found].slice(0, 8);
          if (app.cast) app.cast.readCount = found.length;
          const words = app.cast?.words;
          if (!sheets.length) {
            app.cast = { status: "failed", sheets, error: "I couldn't find anyone in that photo.", ...(words ? { words } : {}) };
            return;
          }
          // No checking step: cut everyone now. Anything off is fixed with a pin.
          app.cast = { status: "review", sheets, ...(words ? { words } : {}) };
          loop.note(`Read the photo: ${sheets.map((s) => `${s.label} (${s.kind}: ${s.features.join(", ")})`).join("; ")}. Cutting their paper dolls now.`);
          cutCast(app, loop);
        },
      }),
      "cast.face": on({
        internal: true,
        args: Type.Object({ index: Type.Integer(), url: Type.String() }),
        run: ({ args, app }) => {
          const sheet = app.cast?.sheets[args.index + (app.cast.sheets.length - (app.cast.readCount ?? app.cast.sheets.length))];
          if (!sheet) return;
          app.faces = { ...(app.faces ?? {}), [sheet.id]: args.url };
          // A doll already cut without its face gets it now.
          for (const j of app.jobs) if (j.face === sheet.id && j.assetId && app.assets[j.assetId]) attachFace(app, j.assetId, sheet.id);
        },
      }),
      "cast.update": on({
        description: "Changes the list of people and pets before cutting (labels, kinds, features, who's included).",
        args: Type.Object({ sheets: Type.Array(Type.Any(), { maxItems: 8 }) }),
        run: ({ args, app }): Result => {
          if (!app.cast || app.cast.status !== "review") return { ok: false, error: "There's no list to change." };
          app.cast.sheets = (args.sheets as Partial<Sheet>[]).map((s) => ({
            id: typeof s.id === "string" ? s.id : newId("who"),
            label: String(s.label ?? "Someone").slice(0, 30),
            kind: kindOf(s.kind),
            features: (Array.isArray(s.features) ? s.features : []).map((f) => String(f).slice(0, 60)).filter(Boolean).slice(0, 10),
            ...(typeof s.skin === "string" && /^skin-[1-6]$/.test(s.skin) ? { skin: s.skin } : {}),
            include: s.include !== false,
          }));
          return OK;
        },
      }),
      "cast.cut": on({
        description: "Cuts a paper doll for everyone on the list and puts them in the picture as a group.",
        run: ({ app }, loop): Result => {
          const cast = app.cast;
          if (!cast || cast.status !== "review") return { ok: false, error: "There's no list to cut." };
          if (!cast.sheets.some((s) => s.include)) return { ok: false, error: "Nobody is ticked." };
          cutCast(app, loop);
          return OK;
        },
      }),
      "cast.dismiss": on({
        run: ({ app }): Result => {
          delete app.cast;
          return OK;
        },
      }),

      // ---------- the inside message ----------
      "card.suggest": on({
        description: "Drafts three inside messages for the card, in a tone (family, friends, clients, coworkers).",
        args: Type.Object({ tone: Type.String({ maxLength: 40 }), about: Type.Optional(Type.String({ maxLength: 300 })) }),
        run: ({ args, app }, loop): Result => {
          app.suggestions = { tone: args.tone, status: "writing", options: [] };
          loop.task("Writing messages", (task) => runWriter(task, args.tone, args.about ?? ""), { key: "writer" });
          return OK;
        },
      }),
      "card.suggested": on({
        internal: true,
        args: Type.Object({ options: Type.Array(Type.String()), error: Type.Optional(Type.String()) }),
        run: ({ args, app }) => {
          const tone = app.suggestions?.tone ?? "";
          app.suggestions = { tone, status: args.options.length ? "ready" : "failed", options: args.options };
        },
      }),

      // ---------- exports ----------
      "export.file": on({
        description: "Makes the picture as a file and posts it in the chat: kind png (a picture) or pdf (a print-ready 5×7 card with bleed, and the inside message if there is one). Use png to show the picture to someone who can't see the scene.",
        args: Type.Object({ kind: Type.Union([Type.Literal("png"), Type.Literal("pdf")]) }),
        run: ({ args }, loop): Result => {
          loop.task(args.kind === "pdf" ? "Making the PDF" : "Making the picture", (task) => runExport(task, args.kind as ExportKind));
          return OK;
        },
      }),
      "export.done": on({
        internal: true,
        args: Type.Object({ kind: Type.String(), name: Type.String(), ref: Type.String(), error: Type.Optional(Type.String()) }),
        run: ({ args }, loop) => {
          if (args.error) return void loop.turn(`${SAY}I couldn't make the ${args.kind.toUpperCase()}: ${args.error}`);
          // Said word for word by the custom turn below: no model call.
          loop.turn(`${SAY}${args.kind === "pdf" ? "Here's your print-ready card" : "Here's your picture"}: ${args.kind === "png" ? `![${args.name}](${args.ref})` : `[${args.name}](${args.ref})`}`);
        },
      }),

      // ---------- versions ----------
      "version.save": on({
        description: "Saves the picture as a named version the person can go back to.",
        args: Type.Object({ name: Type.Optional(Type.String({ maxLength: 40 })) }),
        run: ({ args, app }) => {
          const n = app.versions.length + 1;
          const id = `v${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
          const name = args.name?.trim() || `Version ${n}`;
          app.versions = [...app.versions, { id, name, at: new Date().toISOString(), project: app.project }].slice(-VERSION_LIMIT);
          return { ok: true, id, name };
        },
      }),
      "version.restore": on({
        description: "Goes back to a saved version; it is one undoable change, so nothing is lost.",
        args: Type.Object({ id: Type.String() }),
        run: ({ args, app }): Result => {
          const v = app.versions.find((x) => x.id === args.id);
          if (!v) return { ok: false, error: "That version is gone." };
          replaceProject(app, v.project);
          return OK;
        },
      }),
      "version.delete": on({
        args: Type.Object({ id: Type.String() }),
        run: ({ args, app }): Result => {
          app.versions = app.versions.filter((x) => x.id !== args.id);
          return OK;
        },
      }),

      // ---------- spike tooling ----------
      "spike.result": on({
        internal: true,
        args: Type.Any(),
        run: ({ args, app }) => {
          app.spike.push(args as SpikeRow);
          return app.spike.length;
        },
      }),
    }),
    prompt: ({ text, app }, loop) => {
      castTurn = undefined;
      castMovedOn = true;
      checkToken = undefined;
      checks = 0;
      const spike = spikeCommand(text, loop);
      if (spike) return spike;
      // Photos go straight to the reader: no model turn to decide that. What
      // the person wrote with them ("dressed as a reindeer") goes along.
      const photos = attachedImages(text);
      // Remember what they asked for: a photo often comes a message after the
      // ask ("me as an astronaut", then "here is my photo").
      const said = wordsWith(text);
      if (said) app.asks = [...(app.asks ?? []), said.slice(0, 400)].slice(-4);
      // Once the card has people in it, a picture can be anything (a screenshot
      // of what's wrong, a style, someone new): the agent looks and decides.
      const started = app.project.pieces.some((p) => p.id.startsWith("doll-"));
      if (photos.length && options.filesRoot && !started) {
        const root = options.filesRoot;
        if (app.cast?.status !== "review") remember(app);
        // A second photo adds to a list that's still being checked.
        const keep = app.cast?.status === "review" ? app.cast.sheets : [];
        const words = (app.asks ?? []).join("\n");
        castMovedOn = false;
        app.cast = { status: "reading", sheets: keep, ...(words ? { words } : {}) };
        loop.task("Reading your photo", (task) => runReader(task, root, photos.slice(0, 6), words));
        return photos.length > 1
          ? "Looking at your pictures…"
          : "Looking at your picture…";
      }
      loop.turn(text);
      return undefined;
    },
    turns: {
      model: "default",
      system: TURN_SYSTEM,
      // Shown in each turn; the turn itself reads the state for its pictures.
      context: ({ app }) => {
        current = app;
        const have = uploads(options.filesRoot);
        return have.length ? `Photos the person attached in this chat: ${have.join(", ")}` : "";
      },
      tools: ["look", "edit", "parts.edit", "piece.read", "face.fix", "face.recut", "compose", "cut.new", "people.add", "arrange", "undo", "pins.apply", "pin.undo", "export.file", "project.startOver"],
      maxRounds: MAX_STEPS,
      // A turn that code starts with SAY is said as it is, with no model call;
      // every other turn is the usual tool loop.
      run: async (turn) => {
        if (turn.input.startsWith(SAY)) return turn.say(turn.input.slice(SAY.length));
        if (turn.input.startsWith(CAST_TURN)) {
          const token = turn.input.slice(CAST_TURN.length).split("\u2063")[0];
          if (token !== castTurn) return; // the person has moved on
          castTurn = undefined;
        }
        if (turn.input.startsWith(CHECK_TURN)) {
          if (turn.input.slice(CHECK_TURN.length).split("\u2063")[0] !== checkToken) return;
          checkToken = undefined;
        }
        const messages = [...turn.messages];
        const app = current;
        const last = messages.at(-1);
        if (app && last?.role === "user") messages.splice(-1, 0, { role: "user", content: await pictures(app, attachedImages(turn.input), options.filesRoot) } as never);
        // A model that can't look at pictures refuses them: it works from the words.
        let blind = false;
        const complete = async () => {
          try {
            return await turn.complete(messages);
          } catch (error) {
            if (blind || !messages.some(hasPicture) || /abort|cancel/i.test(String(error))) throw error;
            blind = true;
            messages.splice(0, messages.length, ...messages.map(withoutPictures));
            return await turn.complete(messages);
          }
        };
        for (let round = 0; round < MAX_STEPS; round++) {
          for (const text of turn.steering()) messages.push({ role: "user", content: text });
          const reply = await complete();
          if (reply.calls.length === 0 || !reply.echo) return turn.say(reply.text.trim() || "(No answer.)");
          if (reply.text.trim()) turn.say(reply.text.trim());
          messages.push(reply.echo);
          for (const call of reply.calls) messages.push(await turn.answer(call));
          // What it asked to look at, and the picture after anything that changed it.
          const shown: unknown[] = [];
          const changed = reply.calls.filter((c) => CHANGES.has(c.name));
          const pieces = new Set(reply.calls.flatMap((c) => {
            const a = (c.args ?? {}) as { piece?: unknown };
            return (c.name === "look" || changed.includes(c)) && typeof a.piece === "string" ? [a.piece] : [];
          }));
          if (app && (changed.length || reply.calls.some((c) => c.name === "look" && !(c.args as { piece?: string } | null)?.piece && !(c.args as { photo?: string } | null)?.photo))) shown.push(...(await picture(app, "The picture now:")));
          if (app) for (const id of [...pieces].slice(0, 3)) shown.push(...(await picture(app, `${id} now, close up:`, id)));
          for (const c of reply.calls) {
            const path = c.name === "look" ? (c.args as { photo?: string } | null)?.photo : undefined;
            if (path && uploads(options.filesRoot).includes(path)) shown.push(...(await attachment(options.filesRoot!, path)));
          }
          if (shown.length) messages.push((blind ? withoutPictures({ role: "user", content: shown } as never) : { role: "user", content: shown }) as never);
        }
        turn.say("I ran out of steps. Ask me again in smaller parts.");
      },
    },
  });

type LoopLike = Parameters<NonNullable<Parameters<typeof sceneApp<AppState, unknown>>[0]["prompt"]>>[1];

/** Start a cut job (a background task). */
/** Cut a doll for everyone ticked on the cast, placed as a group. */
function cutCast(app: AppState, loop: LoopLike) {
  const cast = app.cast!;
  const who = cast.sheets.filter((s) => s.include);
  const places = dollPlaces(who, app.project.format);
  const group = newId("cast");
  who.forEach((s, i) => startCut(app, loop, dollPrompt(s), { place: { ...places[i]!, id: newId("doll") }, cast: true, label: s.label, group, ...(s.face ? { face: s.id } : {}) }));
  cast.status = "cutting";
}

/** The dolls are in: build the card around them from what the person asked. */
function castDone(app: AppState, loop: LoopLike) {
  const cast = app.cast!;
  cast.status = "done";
  const dolls = app.project.pieces.filter((p) => p.id.startsWith("doll-")).map((p) => p.id);
  if (castMovedOn) {
    // They asked for something else while the dolls were cut: no rebuild.
    loop.note(`The paper dolls are in the picture (${dolls.join(", ")}).`);
    return;
  }
  const ask = cast.words?.trim() || "a card";
  castTurn = newId("castturn");
  if (cast.adding) {
    checkWork(app, loop, `The new people are on the card (${cast.sheets.map((s) => s.label).join(", ")}): make room for them beside the others.`);
    return;
  }
  loop.turn(`${CAST_TURN}${castTurn}\u2063The paper dolls of the people and pets from the photos are cut and placed (${dolls.join(", ")}). Now make the card around them: "${ask}". Call compose with clear true: the dolls stay, everything else is replaced. Don't cut the people or pets again; build the setting, props and mood around them, and leave the lower middle of the card for them. You may move or resize the dolls with edit so they're the stars of the card.`);
}

/** When the last cut of a composition lands (or fails), tidy the layout once. */
function tidyWhenGroupDone(app: AppState, loop: LoopLike, job: Job) {
  if (!job.group) return;
  const pending = app.jobs.some((j) => j.group === job.group && (j.status === "cutting" || j.status === "checking"));
  if (!pending) startTidy(app, loop);
}

/** Arrange the picture in code (sky, setting on the ground line, subjects in front). */
function startTidy(app: AppState, _loop?: LoopLike) {
  const ops = arrange(app.project, (id) => assetIn(app, id));
  if (ops.length) commit(app, ops);
}

/** Glue a face cut-out into a doll's "face" part (or its head). */
/** Put the person's cut-out head (and their headgear) on their costume body. */
function attachFace(app: AppState, assetId: string, sheetId: string, costume?: string) {
  const asset = app.assets[assetId];
  const raw = app.faces?.[sheetId];
  if (!asset || !raw || asset.photos) return;
  const sheet = sheetOf(app, sheetId);
  let head: Head;
  try {
    head = JSON.parse(raw) as Head;
  } catch {
    head = { url: raw, aspect: 0.83, eyes: [0.5, 0.45] };
  }
  const pet = sheet ? !["adult", "teen", "child", "toddler", "baby"].includes(sheet.kind) : false;
  // Headgear only for a costume we make it for (elf, reindeer, Santa); none otherwise.
  const named = costume ?? sheet?.features.find(isFigure);
  const gear = gearFor(named ? [named] : []);
  app.assets[assetId] = assembleDoll(asset, head, { gear, ...(sheet?.skin ? { skin: sheet.skin } : {}), pet });
}

function startCut(app: AppState, loop: LoopLike, prompt: string, extra: Partial<Pick<Job, "place" | "more" | "replace" | "cast" | "label" | "group" | "face" | "costume" | "ask">> & { differentFrom?: Asset; revise?: Asset; reference?: string }): Job {
  const { differentFrom, revise, label, reference, ...rest } = extra;
  const job: Job = { id: newId("job"), label: (label ?? prompt).slice(0, 80), status: "cutting", ...rest };
  app.jobs = [...app.jobs, job].slice(-MAX_JOBS);
  // A photo doll isn't checked: the checker would see an empty face before the photo is in.
  loop.task(`Cutting ${job.label}`, (task) => runCut(task, job.id, prompt, { ...(differentFrom ? { differentFrom } : {}), ...(revise ? { revise } : {}), ...(reference ? { reference } : {}), ...(rest.face ? { check: false } : {}) }));
  return job;
}

/** Phase 2 spike commands, kept for building the library: /spike, /part, /see, /library. */
function spikeCommand(text: string, loop: LoopLike): string | undefined {
  const t = text.trim();
  // Grading: "/judge <what was asked>" rates the current picture (1–5).
  const jm = t.match(/^\/judge\s+(.+)$/s);
  if (jm) {
    const asked = jm[1]!;
    loop.task("Judging the picture", async (task) => {
      const app = task.state().app;
      const png = (await render(exportSvg(app.project, (id) => assetIn(app, id)), { width: 700 })).png;
      const url = `data:image/png;base64,${Buffer.from(png).toString("base64")}`;
      const reply = await task.complete("default", [
        { role: "system", content: JUDGE_SYSTEM },
        { role: "user", content: [{ type: "text", text: `What the person asked for: ${asked}` }, { type: "image_url", image_url: { url } }] },
      ] as never);
      await task.emit("spike.result", { what: `judge: ${asked.slice(0, 80)}`, ok: true, ms: 0, attempts: 1, errors: [reply.text] } as never);
    });
    return "Judging…";
  }
  const sm = t.match(/^\/see\s+(\S+)\s+(.+)$/);
  if (sm) {
    const asset = STARTER_BY_ID.get(sm[1]!);
    if (!asset) return `No starter piece "${sm[1]}".`;
    const asked = sm[2]!;
    loop.task(`Checking ${asset.name}`, async (task) => {
      const complete: CompleteAny = (model, messages) => task.complete(model, messages as never);
      const r = await checkPiece(complete, asset, asked);
      await task.emit("spike.result", { what: `see ${asset.id} as "${asked}"`, ok: r.pass, ms: r.ms, attempts: 1, errors: [r.sees, r.reason] } as never);
    });
    return `Checking ${asset.name}…`;
  }
  const pm = t.match(/^\/part\s+(\S+)\s+(\S+)\s*:\s*(.+?)(?:\s+x(\d+))?$/);
  if (pm) {
    const asset = STARTER_BY_ID.get(pm[1]!);
    if (!asset) return `No starter piece "${pm[1]}".`;
    const [part, note] = [pm[2]!, pm[3]!];
    const n = Math.min(8, Number(pm[4] ?? 1));
    for (let i = 0; i < n; i++)
      loop.task(`Re-cutting ${asset.name} ${part} (${i + 1}/${n})`, async (task) => {
        const complete: Complete = (model, messages) => task.complete(model, messages);
        const r = await recutPart(complete, asset, part, note);
        const what = `${asset.name} · ${part}: ${note}`;
        await task.emit("spike.result", (r.ok ? { what, ok: true, ms: r.ms, attempts: r.attempts, asset: { ...r.asset, id: `${asset.id}-${i}` } } : { what, ...r }) as never);
      });
    return `Re-cutting ${part} ${n}×…`;
  }
  const lm = t.match(/^\/library\s+(\d+)-(\d+)(?:\s+x(\d+))?$/);
  if (lm) {
    const [from, to, n] = [Number(lm[1]), Number(lm[2]), Math.min(4, Number(lm[3] ?? 2))];
    const items = LIBRARY_PROMPTS.slice(from, to + 1);
    for (const item of items)
      for (let i = 0; i < n; i++)
        loop.task(`Cutting ${item.id} (${i + 1}/${n})`, async (task) => {
          const complete: Complete = (model, messages) => task.complete(model, messages);
          const r = await cutPiece(complete, item.prompt, item.id);
          await task.emit("spike.result", { what: `library:${item.id}`, ...r } as never);
        });
    return `Cutting ${items.length} library pieces × ${n}…`;
  }
  const m = t.match(/^\/spike\s+(.+?)(?:\s+x(\d+))?$/);
  if (m) {
    const what = m[1]!;
    const n = Math.min(8, Number(m[2] ?? 1));
    for (let i = 0; i < n; i++)
      loop.task(`Cutting ${what} (${i + 1}/${n})`, async (task) => {
        const complete: Complete = (model, messages) => task.complete(model, messages);
        const r = await cutPiece(complete, what, `gen-${Date.now().toString(36)}-${i}`);
        await task.emit("spike.result", { what, ...r } as never);
      });
    return `Cutting ${n} × ${what}…`;
  }
  return undefined;
}
