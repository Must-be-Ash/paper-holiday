// Paper Holiday's scene. It draws only from the agent's views and sends ops;
// selection and an in-progress drag are the scene's own UI state. Register
// every kit handler synchronously, first thing, so none misses the replay.
import "./style.css";
import serifUrl from "../../assets/fonts/InstrumentSerif-Regular.ttf?inline";
import serifItalicUrl from "../../assets/fonts/InstrumentSerif-Italic.ttf?inline";
import { type IconName, icon } from "./icons.ts";

const fontFace = document.createElement("style");
fontFace.textContent = `@font-face{font-family:"Instrument Serif";src:url(${serifUrl});font-style:normal}@font-face{font-family:"Instrument Serif";src:url(${serifItalicUrl});font-style:italic}`;
document.head.append(fontFace);
import * as exporter from "./exporter.ts";
import { STARTER, STARTER_BY_ID } from "../../library/starter/index.ts";
import { FORMAT_IDS, FORMATS, type FormatId } from "../../src/doc/formats.ts";
import { TEMPLATES } from "../../src/doc/templates.ts";
import type { Op } from "../../src/doc/ops.ts";
import type { Piece, Project } from "../../src/doc/types.ts";
import { PAPERS } from "../../src/paper/palette.ts";
import { defaultMotion, MOTIONS, type MotionKind } from "../../src/paper/motion.ts";
import { assetThumb, paperAfter, pieceTransform, renderPicture, STYLES, type Style, swatch } from "../../src/paper/render.ts";
import type { Asset } from "../../src/paper/types.ts";

// ---------- replay ----------
// Opening a chat replays every view it was ever sent. The host removes a scene
// that hasn't finished replaying in 8 seconds, so replayed values are only
// stored, and the page is drawn once when they stop coming.
const waiting = new Set<() => void>();
let settle: ReturnType<typeof setTimeout> | undefined;
function paint(fn: () => void, replay: boolean) {
  if (!replay) return fn();
  waiting.add(fn);
  clearTimeout(settle);
  settle = setTimeout(() => {
    const fns = [...waiting];
    waiting.clear();
    for (const f of fns) f();
  }, 30);
}

// ---------- state from the agent ----------
let project: Project | undefined;
const generated = new Map<string, Asset>();
const assetOf = (id: string) => generated.get(id) ?? STARTER_BY_ID.get(id);

kit.view<Project>("project", (p, replay) => {
  project = p;
  paint(draw, replay);
});
type History = { canUndo: boolean; canRedo: boolean; versions: { id: string; name: string; at: string }[] };
let history: History = { canUndo: false, canRedo: false, versions: [] };
kit.view<History>("history", (h, replay) => {
  history = h;
  paint(showHistory, replay);
});
type Version = { id: string; name: string; at: string; project: Project };
type PinStatus = "draft" | "queued" | "cutting" | "checking" | "ready" | "failed" | "accepted" | "undone";
type Pin = { id: string; n: number; pieceId: string | null; part: string | null; at: [number, number]; note: string; status: PinStatus; before?: string; after?: string; checker?: string; error?: string };
type Job = { id: string; label: string; status: "cutting" | "checking" | "done" | "failed"; error?: string; replace?: string; place?: unknown; cast?: boolean; assetId?: string };
type Sheet = { id: string; label: string; kind: string; features: string[]; skin?: string; include: boolean };
type Cast = { status: "reading" | "review" | "cutting" | "done" | "failed"; sheets: Sheet[]; error?: string };
let cast: Cast | null = null;
/** The person's edits to the list, before cutting (scene-local until "Cut them"). */
let castDraft: Sheet[] | null = null;
/** The agent's list as last seen: when it changes (a new photo, an edit from
 * the chat), the person's draft starts again from it. */
let castSeen = "";
kit.view<Cast | null>("cast", (c, replay) => {
  const seen = JSON.stringify(c?.sheets ?? null);
  if (c?.status !== "review") castDraft = null;
  else if (!castDraft || seen !== castSeen) castDraft = structuredClone(c.sheets);
  castSeen = seen;
  cast = c;
  paint(showCast, replay);
});
type Suggestions = { tone: string; status: "writing" | "ready" | "failed"; options: string[] } | null;
let suggestions: Suggestions = null;
kit.view<Suggestions>("suggestions", (x) => {
  suggestions = x;
  if (!$("insidepanel").hidden) showInside();
});
let pins: Pin[] = [];
let jobs: Job[] = [];
let thinking = false;
kit.view<Pin[]>("pins", (p, replay) => {
  pins = p ?? [];
  paint(showPins, replay);
});
const showJobs = () => {
  showWork();
  if (!$("library").hidden) showLibrary();
};
kit.view<Job[]>("jobs", (j, replay) => {
  jobs = j ?? [];
  paint(showJobs, replay);
});
let tidying = false;
kit.view<boolean>("tidying", (x, replay) => {
  tidying = Boolean(x);
  paint(showWork, replay);
});
kit.onTurn((turn, replay) => {
  thinking = turn.active;
  paint(showWork, replay);
});
const versions = new Map<string, Version>();
kit.family<Version>("version", (id, v, replay) => {
  if (v) versions.set(id, v);
  else versions.delete(id);
  paint(showVersions, replay);
});
kit.family<Asset>("asset", (id, asset, replay) => {
  if (asset) generated.set(id, asset);
  else generated.delete(id);
  paint(draw, replay);
});

// ---------- the page ----------
const STYLE_NAMES: Record<Style, string> = { shadowbox: "Shadow-box", construction: "Construction", mixed: "Collage", gouache: "Painted" };
const RAIL: [string, IconName, string][] = [
  ["library", "plus", "Add a piece"], ["templates", "templates", "Templates"], ["background", "bucket", "Background"], ["style", "layers", "Next paper style"], ["look", "look", "Format & motion"],
  ["versions", "versions", "Versions"],
];
document.getElementById("app")!.innerHTML = `
  <div class="brand">Paper <em>Holiday</em></div>
  <button type="button" id="stylecycle" data-tip="Click for the next style" aria-label="Paper style: click for the next one"><span id="stylename"></span><span id="styledots">${STYLES.map(() => "<i></i>").join("")}</span></button>
  <div class="topright">
    <div id="history-btns" class="iconpair">
      <button type="button" class="ib" data-hist="undo" data-tip="Undo  ⌘Z" aria-label="Undo">${icon("undo")}</button>
      <button type="button" class="ib" data-hist="redo" data-tip="Redo  ⇧⌘Z" aria-label="Redo">${icon("redo")}</button>
    </div>
    <button type="button" id="open-export" class="cta">${icon("export", 16)}<span>Export</span></button>
  </div>
  <nav id="rail" aria-label="Tools">${RAIL.map(([id, ic, tip]) => `<button type="button" class="ib" data-rail="${id}" data-tip="${tip}" aria-label="${tip}">${icon(ic, 20)}</button>`).join("")}</nav>
  <aside id="drawer">
    <section id="library" class="panel" hidden>
      <div class="ptitle"><h3>Library</h3><button type="button" class="ib sm" data-lclose aria-label="Close">${icon("close", 16)}</button></div>
      <div class="lcut"><div class="field">${icon("cut", 15)}<input id="lcut" type="text" placeholder="A sledding penguin, a Diwali lamp…" aria-label="Cut something new"></div><button type="button" id="lcut-go" class="cta sm">Cut</button></div>
      <p class="hintline">Don't see it? Name anything and it's cut from paper for you, about half a minute.</p>
      <div id="lgrid"></div>
    </section>
    <section id="templates" class="panel" hidden>
      <div class="ptitle"><h3>Templates</h3><button type="button" class="ib sm" data-tclose aria-label="Close">${icon("close", 16)}</button></div>
      <div id="tgrid"></div>
      <p class="hintline">Replaces the picture. Undo brings it back.</p>
    </section>
    <section id="look" class="panel" hidden>
      <div class="ptitle"><h3>Format & motion</h3><button type="button" class="ib sm" data-rclose aria-label="Close">${icon("close", 16)}</button></div>
      <div id="styles" hidden></div>
      <label class="lbl">Format</label>
      <div class="opts" id="formats" role="group" aria-label="Format">${FORMAT_IDS.map((f) => `<button type="button" data-format="${f}">${FORMATS[f].label}</button>`).join("")}</div>
      <label class="lbl">Motion</label>
      <div class="opts" id="live-btns"><button type="button" data-live="alive">${icon("play", 14)} Alive</button><button type="button" data-live="still">${icon("pause", 14)} Still</button></div>
    </section>
    <section id="versions" class="panel" hidden>
      <div class="ptitle"><h3>Versions</h3><button type="button" class="ib sm" data-rclose aria-label="Close">${icon("close", 16)}</button></div>
      <button type="button" id="save-version" class="ghost">${icon("plus", 15)} Save this version</button>
      <button type="button" id="new-card" class="ghost">${icon("cut", 15)} New card</button>
      <p class="note">Starts a fresh card. This one stays here in Versions.</p>
      <div id="vlist"></div>
    </section>
    <section id="castpanel" class="panel" hidden></section>
    <section id="insidepanel" class="panel" hidden></section>
    <section id="palette" class="panel" hidden>
      <div class="ptitle"><h3 id="ptitle">Paper</h3><button type="button" class="ib sm" data-pclose aria-label="Close">${icon("close", 16)}</button></div>
      <div id="chips" class="chiprow"></div>
      <div id="swatches"></div>
    </section>
  </aside>
  <main id="stagewrap">
    <div id="stage"></div>
    <div id="guides"></div>
    <div id="pinlayer"></div>
    <div id="frame"><div class="lockbadge">${icon("lock", 12)}</div><div class="handle rotate" data-handle="rotate" title="Rotate"></div><div class="handle scale" data-handle="scale" title="Resize"></div><div class="handle grab" data-handle="move" title="Move">${icon("move", 14)}</div></div>
    <div id="actions" class="seltools">
      <span id="label" class="crumb"></span>
      <div class="bar">
        <button type="button" data-act="pin" class="tool accent">${icon("pin", 16)}<span>Pin</span></button>
        <button type="button" data-act="paper" class="tool">${icon("paper", 16)}<span>Paper</span></button>
        <button type="button" data-act="another" class="tool">${icon("cut", 16)}<span>Another</span></button>
        <button type="button" data-act="more" class="ib" aria-label="More">${icon("more", 18)}</button>
      </div>
      <div id="moremenu" class="menu" hidden>
        <div class="mrow"><span>Depth</span><span class="stepper"><button type="button" class="ib sm" data-act="further" aria-label="Further back">${icon("down", 16)}</button><span id="depth" class="depth"></span><button type="button" class="ib sm" data-act="closer" aria-label="Closer">${icon("up", 16)}</button></span></div>
        <button type="button" data-act="forward">${icon("front", 16)} Bring forward</button>
        <button type="button" data-act="backward">${icon("back", 16)} Send backward</button>
        <button type="button" data-act="flip">${icon("flip", 16)} Flip</button>
        <button type="button" data-act="motion">${icon("motion", 16)} Motion: <span id="motion-name">Bob</span></button>
        <button type="button" data-act="duplicate">${icon("copy", 16)} Duplicate</button>
        <button type="button" data-act="lock">${icon("lock", 16)} <span class="locklabel">Lock</span></button>
        <hr><button type="button" data-act="delete" class="danger">${icon("trash", 16)} Delete</button>
      </div>
    </div>
    <div id="pincard" hidden></div>
    <div id="toast" role="status"></div>
  </main>
  <div id="pill">
    <span id="hint"></span>
    <div id="workbar"></div>
  </div>`;
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const stage = $("stage"), frame = $("frame"), wrap = $("stagewrap"), guides = $("guides"), toast = $("toast");

// ---------- helpers ----------
const size = () => FORMATS[project!.format];
/** CSS pixels per canvas unit. */
const scaleK = () => stage.getBoundingClientRect().width / size().width;
const toCanvas = (cx: number, cy: number) => {
  const r = stage.getBoundingClientRect(), k = scaleK();
  return { x: (cx - r.left) / k, y: (cy - r.top) / k };
};
const pieceById = (id: string | null) => project?.pieces.find((p) => p.id === id);
const pieceEl = (id: string) => stage.querySelector<SVGGElement>(`[data-piece="${CSS.escape(id)}"]`);

let toastTimer: ReturnType<typeof setTimeout> | undefined;
function say(text: string) {
  toast.textContent = text;
  toast.classList.add("on");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("on"), 2600);
}

/** Send ops as one change; show the agent's refusal if there is one. */
// One message to the agent at a time. While the agent is busy the kit holds
// what we send and lets it all go at once when it's free; the host stops a
// scene that sends more than 20 messages in a second. So: a queue of one, and
// edits that pile up while waiting go as one edit.
let chain: Promise<unknown> = Promise.resolve();
let waitingEdit: { ops: Op[]; sent: Promise<{ ok: boolean; error?: string }> } | undefined;
function send<R = unknown>(name: string, args?: unknown): Promise<R> {
  const sent = chain.then(() => kit.send<R>(name, args));
  chain = sent.catch(() => undefined);
  return sent;
}
function sendEdit(ops: Op[]) {
  if (waitingEdit) {
    waitingEdit.ops.push(...ops);
    return waitingEdit.sent;
  }
  const entry = { ops: [...ops] } as { ops: Op[]; sent: Promise<{ ok: boolean; error?: string }> };
  entry.sent = chain.then(() => {
    waitingEdit = undefined;
    // A colour picked five times is one change: keep the last background.
    const last = entry.ops.map((o) => o.op).lastIndexOf("setBackground");
    const merged = entry.ops.filter((o, i) => o.op !== "setBackground" || i === last);
    return kit.send<{ ok: boolean; error?: string }>("edit", { ops: merged });
  });
  chain = entry.sent.catch(() => undefined);
  waitingEdit = entry;
  return entry.sent;
}

async function edit(ops: Op[]) {
  welcomeDismissed = true;
  if (thinking) say("Got it. It goes in as soon as I finish this step.");
  try {
    const r = await sendEdit(ops);
    if (!r.ok) say(r.error ?? "That didn't work.");
  } catch (error) {
    say(String((error as Error).message ?? error) === "busy" ? "One moment…" : "Couldn't send that.");
  }
}

// ---------- drawing ----------
function fit() {
  if (!project) return;
  const { width, height } = size();
  const box = wrap.getBoundingClientRect();
  // Room for the rail on the left (and its mirror on the right), the corners
  // above and the pill below. Panels float over the card; they never resize it.
  const phone = box.width <= 640;
  const k = Math.min((box.width - (phone ? 32 : 2 * 96)) / width, (box.height - (phone ? 290 : 180)) / height);
  stage.style.width = `${Math.max(50, width * k)}px`;
  stage.style.height = `${Math.max(50, height * k)}px`;
}

function draw() {
  if (!project) return;
  const { width, height } = size();
  const pieces = project.pieces.flatMap((p) => {
    const asset = assetOf(previewing.get(p.id) ?? p.assetId);
    return asset ? [{ ...p, asset }] : [];
  });
  stage.innerHTML = renderPicture({ width, height, background: project.background, style: project.style, pieces, snow: Boolean(project.snow) }, { interactive: true, ...(alive ? { motion: "live" as const } : {}) });
  document.querySelectorAll<HTMLButtonElement>("[data-live]").forEach((b) => b.classList.toggle("on", b.dataset.live === "snow" ? Boolean(project!.snow) : (b.dataset.live === "alive") === alive));
  if (firstPaint === undefined) {
    firstPaint = Math.round(performance.now());
    document.documentElement.dataset.firstPaint = String(firstPaint);
  }
  if (sel.piece && !pieceById(sel.piece)) sel = { piece: null, part: null };
  $("stylename").textContent = STYLE_NAMES[project.style];
  document.querySelectorAll<HTMLElement>("#styledots i").forEach((d, i) => d.classList.toggle("on", STYLES[i] === project!.style));
  document.querySelectorAll<HTMLButtonElement>("[data-format]").forEach((b) => b.classList.toggle("on", b.dataset.format === project!.format));
  fit();
  showSelection();
  showVersions();
  showPins();
  if (!$("library").hidden) showLibrary();
}

/** Motion is a viewing mode of this scene, not part of the picture. */
let alive = true;

/** Parallax: layers shift by depth with the pointer or the phone's tilt, and
 * drift gently when nothing moves them. */
let lean = { x: 0, y: 0, at: 0 };
function parallax(now: number) {
  const layers = stage.querySelectorAll<SVGGElement>("[data-layer]");
  if (alive && !drag) {
    const idle = now - lean.at > 3000;
    const lx = idle ? Math.sin(now / 2500) * 0.6 : lean.x;
    const ly = idle ? 0 : lean.y;
    layers.forEach((g) => {
      const depth = Number(g.dataset.layer) - 2;
      g.style.transform = `translate(${(lx * depth * 4).toFixed(2)}px, ${(ly * depth * 2).toFixed(2)}px)`;
    });
  } else layers.forEach((g) => (g.style.transform = ""));
  requestAnimationFrame(parallax);
}
requestAnimationFrame(parallax);
stage.addEventListener("pointermove", (event) => {
  const r = stage.getBoundingClientRect();
  lean = { x: ((event.clientX - r.left) / r.width - 0.5) * 2, y: ((event.clientY - r.top) / r.height - 0.5) * 2, at: performance.now() };
});
window.addEventListener("deviceorientation", (event) => {
  if (event.gamma == null || event.beta == null) return;
  lean = { x: Math.max(-1, Math.min(1, event.gamma / 30)), y: Math.max(-1, Math.min(1, (event.beta - 45) / 30)), at: performance.now() };
});

/** Before/after: piece id → the asset to show instead (scene-only, never sent). */
const previewing = new Map<string, string>();

// ---------- selection ----------
type Selection = { piece: string | null; part: string | null };
/** The background is selectable like a piece: tap empty sky. */
const BG = "__background";
let sel: Selection = { piece: null, part: null };
/** The paper the palette is changing (one of the selection's papers). */
let paletteFrom: string | null = null;
const select = (next: Selection) => {
  // A new selection starts the palette on its own most-used paper.
  if (next.piece !== sel.piece || next.part !== sel.part) paletteFrom = null;
  sel = next;
  showSelection();
  tellSelection();
};

/** The agent knows what "this" is: the selection goes to it once it settles. */
let told = "";
let telling: ReturnType<typeof setTimeout> | undefined;
function tellSelection(tries = 5) {
  clearTimeout(telling);
  telling = setTimeout(() => {
    const now = { piece: sel.piece === BG ? "background" : sel.piece, part: sel.part };
    const key = JSON.stringify(now);
    if (key === told) return;
    kit.send("select", now, { latest: "select" }).then(() => { told = key; }, () => { if (tries) telling = setTimeout(() => tellSelection(tries - 1), 1000); });
  }, 250);
}
// A reopened chat starts with nothing selected, whatever was selected before.
kit.view<unknown>("selected", (was, replay) => {
  if (replay && was) paint(tellSelection as () => void, replay);
});

function showSelection() {
  stage.querySelectorAll(".hl").forEach((el) => el.classList.remove("hl"));
  $("app").classList.toggle("bg-sel", sel.piece === BG);
  if (sel.piece === BG) {
    $("app").classList.add("has-sel");
    $("moremenu").hidden = true;
    placeFrame(stage);
    $("label").textContent = "Background";
    showHint("Pin a note anywhere on it, or change its paper");
    return;
  }
  const el = sel.piece ? pieceEl(sel.piece) : null;
  const piece = pieceById(sel.piece);
  $("app").classList.toggle("has-sel", Boolean(piece));
  if (!$("palette").hidden) showPalette();
  if (!el || !piece) {
    frame.style.display = "none";
    $("moremenu").hidden = true;
    showHint();
    return;
  }
  if (sel.part) el.querySelector(`[data-part="${CSS.escape(sel.part)}"]`)?.classList.add("hl");
  placeFrame(el);
  showDepth(piece);
  const kind = piece.motion?.kind ?? (assetOf(piece.assetId) ? defaultMotion(assetOf(piece.assetId)!) : "none");
  $("motion-name").textContent = kind === "none" ? "Still" : kind[0]!.toUpperCase() + kind.slice(1);
  showLock(piece);
  const name = assetOf(piece.assetId)?.name ?? piece.assetId;
  $("label").textContent = sel.part ? `${name} › ${sel.part.replace(/-/g, " ")}` : name;
  showHint(piece.locked ? "You locked this. Unlock it from ⋯ to change it."
    : sel.part ? "Esc goes back to the whole piece." : "Drag to move it · tap again to pick a part");
}

const LAYER_NAMES = ["Sky", "Far", "Middle", "Near", "Front"];

/** The depth stepper: five dots, the piece's layer filled. */
function showDepth(piece: Piece) {
  $("depth").innerHTML = `${LAYER_NAMES.map((_, i) => `<i class="${i === piece.layer ? "on" : ""}"></i>`).join("")}<b>${LAYER_NAMES[piece.layer]}</b>`;
  const same = project!.pieces.filter((p) => p.layer === piece.layer);
  const at = same.indexOf(piece);
  const set = (act: string, disabled: boolean) => (document.querySelector(`[data-act="${act}"]`) as HTMLButtonElement).disabled = disabled;
  set("further", piece.layer === 0);
  set("closer", piece.layer === LAYER_NAMES.length - 1);
  set("backward", at <= 0);
  set("forward", at >= same.length - 1);
}

/** A locked piece keeps its frame but loses its handles and its other actions. */
function showLock(piece: Piece) {
  frame.classList.toggle("locked", piece.locked);
  const lock = document.querySelector<HTMLButtonElement>('[data-act="lock"]')!;
  lock.innerHTML = `${icon(piece.locked ? "unlock" : "lock", 16)} ${piece.locked ? "Unlock" : "Lock"}`;
  lock.classList.toggle("on", piece.locked);
  const depthActs = ["further", "closer", "backward", "forward"];
  document.querySelectorAll<HTMLButtonElement>("#actions button").forEach((b) => {
    const act = b.dataset.act ?? "";
    // Depth buttons keep showDepth's limits unless locked; the rest follow the lock.
    if (depthActs.includes(act)) b.disabled ||= piece.locked;
    else b.disabled = piece.locked && !["lock", "duplicate", "more"].includes(act);
  });
}

function placeFrame(el: Element) {
  const r = el.getBoundingClientRect(), w = wrap.getBoundingClientRect();
  Object.assign(frame.style, {
    display: "block", left: `${r.left - w.left - 6}px`, top: `${r.top - w.top - 6}px`,
    width: `${r.width + 12}px`, height: `${r.height + 12}px`,
  });
  placeTools(r, w);
}

/** The selection toolbar floats above the piece (below it when there's no room), centred, inside the stage. */
function placeTools(r: DOMRect, w: DOMRect) {
  const tools = $("actions");
  const tw = tools.offsetWidth || 300, th = tools.offsetHeight || 60;
  let left = r.left - w.left + r.width / 2 - tw / 2;
  left = Math.max(8, Math.min(w.width - tw - 8, left));
  // Above the piece; below it when there's no room above. The background's
  // bar sits just inside the top of the card.
  let top = r.top - w.top - th - 40;
  if (sel.piece === BG) top = r.top - w.top + 14;
  else if (top < 64) top = Math.min(w.height - th - 70, r.bottom - w.top + 14);
  tools.style.left = `${left}px`;
  tools.style.top = `${top}px`;
}

// ---------- dragging: move, scale, rotate ----------
type Drag = {
  kind: "move" | "scale" | "rotate";
  id: string;
  start: Piece;
  /** Pointer at the start, in canvas units. */
  px: number;
  py: number;
  /** The live values. */
  now: Piece;
  moved: boolean;
  pointerId: number;
  /** The pivot for scale and rotate (the piece's anchor), in canvas units. */
  cx: number;
  cy: number;
};
let drag: Drag | undefined;
let suppressClick = false;

const SNAP = 8; // canvas units
const ROT_SNAP = 4; // degrees

/** Live preview: move only this piece's group; the view redraws on commit. */
function preview(p: Piece) {
  const el = pieceEl(p.id), asset = assetOf(p.assetId);
  if (!el || !asset || !project) return;
  el.setAttribute("transform", pieceTransform({ ...p, asset }, project.style));
  placeFrame(el);
}

/** Snap a moving piece to the centre line and to its layer-mates' baselines. */
function snapMove(p: Piece) {
  const { width } = size();
  const lines: { x?: number; y?: number }[] = [];
  let { x, y } = p;
  if (Math.abs(x - width / 2) < SNAP) {
    x = width / 2;
    lines.push({ x });
  }
  const mates = project!.pieces.filter((q) => q.id !== p.id && q.layer === p.layer);
  const base = mates.map((q) => q.y).find((qy) => Math.abs(qy - y) < SNAP);
  if (base !== undefined) {
    y = base;
    lines.push({ y });
  }
  showGuides(lines);
  return { ...p, x, y };
}

function showGuides(lines: { x?: number; y?: number }[]) {
  const r = stage.getBoundingClientRect(), w = wrap.getBoundingClientRect(), k = scaleK();
  const [t, rt, b, l] = size().safe;
  const safe = `<div class="safe" style="left:${r.left - w.left + l * k}px;top:${r.top - w.top + t * k}px;width:${r.width - (l + rt) * k}px;height:${r.height - (t + b) * k}px"></div>`;
  guides.innerHTML = safe + lines.map((l) => l.x !== undefined
    ? `<div class="guide v" style="left:${r.left - w.left + l.x * k}px;top:${r.top - w.top}px;height:${r.height}px"></div>`
    : `<div class="guide h" style="top:${r.top - w.top + l.y! * k}px;left:${r.left - w.left}px;width:${r.width}px"></div>`).join("");
}

function startDrag(kind: Drag["kind"], id: string, event: PointerEvent) {
  const piece = pieceById(id);
  if (!piece) return;
  const { x, y } = toCanvas(event.clientX, event.clientY);
  drag = { kind, id, start: piece, now: piece, px: x, py: y, moved: false, pointerId: event.pointerId, cx: piece.x, cy: piece.y };
  (event.target as Element).setPointerCapture?.(event.pointerId);
}

function moveDrag(event: PointerEvent) {
  if (!drag || event.pointerId !== drag.pointerId) return;
  const { x, y } = toCanvas(event.clientX, event.clientY);
  if (!drag.moved && Math.hypot(x - drag.px, y - drag.py) * scaleK() < 4) return;
  drag.moved = true;
  const s = drag.start;
  if (drag.kind === "move") {
    drag.now = snapMove({ ...s, x: s.x + (x - drag.px), y: s.y + (y - drag.py) });
  } else if (drag.kind === "scale") {
    const d0 = Math.hypot(drag.px - drag.cx, drag.py - drag.cy) || 1;
    const d1 = Math.hypot(x - drag.cx, y - drag.cy);
    drag.now = { ...s, scale: Math.max(0.08, Math.min(6, s.scale * (d1 / d0))) };
    showGuides([]);
  } else {
    const a0 = Math.atan2(drag.py - drag.cy, drag.px - drag.cx);
    const a1 = Math.atan2(y - drag.cy, x - drag.cx);
    let rot = s.rot + ((a1 - a0) * 180) / Math.PI;
    rot = ((rot % 360) + 540) % 360 - 180;
    if (Math.abs(rot) < ROT_SNAP) rot = 0;
    drag.now = { ...s, rot };
  }
  preview(drag.now);
}

function endDrag(event: PointerEvent) {
  if (!drag || event.pointerId !== drag.pointerId) return;
  const d = drag;
  drag = undefined;
  guides.innerHTML = "";
  if (!d.moved) return;
  suppressClick = true;
  const { x, y, scale, rot } = d.now;
  const op: Op = d.kind === "move" ? { op: "transform", id: d.id, x, y } : d.kind === "scale" ? { op: "transform", id: d.id, scale } : { op: "transform", id: d.id, rot };
  // Use the new values at once; the agent's view confirms them. Without this a
  // drag started before the confirmation begins from the old size.
  if (project) project = { ...project, pieces: project.pieces.map((p) => (p.id === d.id ? { ...p, x, y, scale, rot } : p)) };
  void edit([op]);
}

// A press on the selected piece starts a move; on a handle, a scale or rotate.
let downAt = { x: 0, y: 0 };
stage.addEventListener("pointerdown", (event) => {
  downAt = { x: event.clientX, y: event.clientY };
  const id = (event.target as Element).closest("[data-piece]")?.getAttribute("data-piece");
  if (!pinning && id && id === sel.piece && !pieceById(id)?.locked) startDrag("move", id, event);
});
frame.addEventListener("pointerdown", (event) => {
  const handle = (event.target as HTMLElement).closest<HTMLElement>("[data-handle]")?.dataset.handle as "scale" | "rotate" | "move" | undefined;
  if (handle && sel.piece && !pieceById(sel.piece)?.locked) {
    event.stopPropagation();
    startDrag(handle, sel.piece, event);
  }
});
for (const el of [stage, frame]) {
  el.addEventListener("pointermove", moveDrag);
  el.addEventListener("pointerup", endDrag);
  el.addEventListener("pointercancel", endDrag);
}

// ---------- taps ----------
stage.addEventListener("click", (event) => {
  if (suppressClick) {
    suppressClick = false;
    return;
  }
  // A press that travelled isn't a tap (a drag on a locked piece, say).
  if (Math.hypot(event.clientX - downAt.x, event.clientY - downAt.y) > 6) return;
  if (pinning) {
    stopPinning();
    const target = event.target as Element;
    // With the background selected, a pin is on the background wherever it lands.
    const onBg = sel.piece === BG;
    const pieceId = onBg ? null : target.closest("[data-piece]")?.getAttribute("data-piece") ?? null;
    const part = pieceId ? target.closest("[data-part]")?.getAttribute("data-part") ?? null : null;
    const { x, y } = toCanvas(event.clientX, event.clientY);
    if (pieceId && pieceById(pieceId)?.locked) return say("That piece is locked; unlock it to fix it.");
    return newPinCard({ pieceId, part }, [x, y]);
  }
  const target = event.target as Element;
  const id = target.closest("[data-piece]")?.getAttribute("data-piece") ?? null;
  // Empty paper (no piece under the tap) is the background.
  if (!id) return select(sel.piece === BG ? { piece: null, part: null } : { piece: BG, part: null });
  if (id !== sel.piece) return select({ piece: id, part: null });
  const part = target.closest("[data-part]")?.getAttribute("data-part") ?? null;
  select({ piece: id, part: part === sel.part ? null : part });
});
wrap.addEventListener("click", (event) => {
  if (event.target === wrap) select({ piece: null, part: null });
});
// Arrow keys nudge the selected piece: 4 units, or 20 with Shift. A run of
// presses is saved as one change, half a second after the last one.
let nudgeTimer: ReturnType<typeof setTimeout> | undefined;
function nudge(dx: number, dy: number) {
  const piece = pieceById(sel.piece);
  if (!piece || piece.locked || !project) return;
  const moved = { ...piece, x: piece.x + dx, y: piece.y + dy };
  project = { ...project, pieces: project.pieces.map((p) => (p.id === piece.id ? moved : p)) };
  preview(moved);
  clearTimeout(nudgeTimer);
  nudgeTimer = setTimeout(() => void edit([{ op: "transform", id: moved.id, x: moved.x, y: moved.y }]), 500);
}
document.addEventListener("keydown", (event) => {
  const arrows: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  const dir = arrows[event.key];
  if (dir && sel.piece && sel.piece !== BG && !(event.target as HTMLElement).closest("input,textarea,select")) {
    event.preventDefault();
    const step = event.shiftKey ? 20 : 4;
    return nudge(dir[0] * step, dir[1] * step);
  }

  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z") {
    event.preventDefault();
    return void step(event.shiftKey ? "redo" : "undo");
  }
  if ((event.key === "Delete" || event.key === "Backspace") && sel.piece && !(event.target as HTMLElement).closest("input,textarea")) {
    event.preventDefault();
    return deleteSelected();
  }
  if (event.key === "Escape" && pinning) return stopPinning();
  if (event.key === "Escape" && !$("pincard").hidden) return closePinCard();
  if (event.key === "Escape" && !$("palette").hidden) return void ($("palette").hidden = true);
  if (event.key === "Escape") select(sel.part ? { piece: sel.piece, part: null } : { piece: null, part: null });
});

// ---------- paper palette ----------
/** The papers showing in the selection now (after recolour rules), most-used first. */
function papersInSelection(piece: Piece): string[] {
  const asset = assetOf(piece.assetId);
  if (!asset) return [];
  const count = new Map<string, number>();
  for (const part of asset.parts) {
    if (sel.part && part.name !== sel.part) continue;
    for (const shape of part.shapes) {
      const p = paperAfter(piece.recolour, part.name, shape.paper);
      count.set(p, (count.get(p) ?? 0) + 1);
    }
  }
  return [...count].sort((a, b) => b[1] - a[1]).map(([p]) => p);
}


function showPalette() {
  if (!project) return;
  const piece = pieceById(sel.piece);
  const style = project.style;
  if (piece) {
    const papers = papersInSelection(piece);
    if (!paletteFrom || !papers.includes(paletteFrom)) paletteFrom = papers[0] ?? null;
    const name = assetOf(piece.assetId)?.name ?? "";
    $("ptitle").textContent = sel.part ? `Paper · ${name} › ${sel.part.replace(/-/g, " ")}` : `Paper · ${name}`;
    $("chips").innerHTML = `<span class="hintline">Change:</span>${papers.map((p) =>
      `<button type="button" class="chip${p === paletteFrom ? " on" : ""}" data-from="${p}" title="${p}">${swatch(p, style, 22, `chip-${p}`)}<span>${p}</span></button>`).join("")}`;
  } else {
    paletteFrom = project.background;
    $("ptitle").textContent = "Background paper";
    $("chips").innerHTML = "";
  }
  $("swatches").innerHTML = PAPERS.map((p) =>
    `<button type="button" class="sw${p === paletteFrom ? " on" : ""}" data-to="${p}" title="${p}">${swatch(p, style, 34)}</button>`).join("");
  closeLibrary();
  $("palette").hidden = false;
}

$("palette").addEventListener("click", (event) => {
  const el = (event.target as HTMLElement).closest("button");
  if (!el || !project) return;
  if (el.hasAttribute("data-pclose")) {
    $("palette").hidden = true;
    return;
  }
  if (el.dataset.from) {
    paletteFrom = el.dataset.from;
    showPalette();
    return;
  }
  const to = el.dataset.to;
  if (!to || to === paletteFrom) return;
  const piece = pieceById(sel.piece);
  if (!piece) return void edit([{ op: "setBackground", paper: to }]);
  if (!paletteFrom) return;
  const op: Op = sel.part ? { op: "recolour", id: piece.id, part: sel.part, from: paletteFrom, to } : { op: "recolour", id: piece.id, from: paletteFrom, to };
  paletteFrom = to;
  void edit([op]);
});

/** Keep a dropdown inside the window: open on the side with more room, no
 * taller than that room (it scrolls), and nudged in from the side edges. */
function placeMenu(menu: HTMLElement) {
  const pad = 8;
  menu.classList.remove("up");
  menu.style.maxHeight = "";
  menu.style.transform = "";
  const anchor = (menu.offsetParent ?? menu.parentElement ?? document.body).getBoundingClientRect();
  const below = window.innerHeight - anchor.bottom - pad - 6;
  const above = anchor.top - pad - 6;
  const natural = menu.scrollHeight;
  const up = natural > below && above > below;
  menu.classList.toggle("up", up);
  menu.style.maxHeight = `${Math.max(120, up ? above : below)}px`;
  const r = menu.getBoundingClientRect();
  const dx = r.left < pad ? pad - r.left : r.right > window.innerWidth - pad ? window.innerWidth - pad - r.right : 0;
  if (dx) menu.style.transform = `translateX(${Math.round(dx)}px)`;
}

/** "Another": ask how it should differ, then cut a new one that swaps in. */
function anotherCard(pieceId: string, name: string) {
  const card = $("pincard");
  card.dataset.pin = "";
  card.innerHTML = `<div class="ptarget">${icon("cut", 16)} Another ${name.toLowerCase()}</div>
    <textarea id="another-how" rows="2" placeholder="What should change? Leave empty for a whole new design"></textarea>
    <div class="prow"><button type="button" data-pc="cancel">Cancel</button><button type="button" class="cta sm" data-pc="cut">Cut it</button></div>`;
  card.hidden = false;
  const piece = pieceById(pieceId)!;
  placeCard([piece.x, piece.y - 100], pieceId);
  ($("another-how") as HTMLTextAreaElement).focus();
  card.onclick = (event) => {
    const act = (event.target as HTMLElement).closest<HTMLElement>("[data-pc]")?.dataset.pc;
    if (act === "cancel") return closePinCard();
    if (act === "cut") {
      const how = ($("another-how") as HTMLTextAreaElement).value.trim();
      closePinCard();
      // Words say what to change (the rest stays); no words: a fresh design.
      if (how) void cutNew(how, { replace: pieceId, revise: true });
      else void cutNew(`another ${name.toLowerCase()}, in a different style`, { replace: pieceId, vary: true });
    }
  };
}

function deleteSelected() {
  const piece = pieceById(sel.piece);
  if (!piece || piece.locked) return;
  void edit([{ op: "remove", id: piece.id }]);
  select({ piece: null, part: null });
}

$("stylecycle").addEventListener("click", () => {
  if (!project) return;
  const next = STYLES[(STYLES.indexOf(project.style) + 1) % STYLES.length]!;
  void edit([{ op: "setStyle", style: next }]);
});
$("styles").addEventListener("click", (event) => {
  const style = (event.target as HTMLElement).closest("button")?.dataset.style as Style | undefined;
  if (style && project && style !== project.style) void edit([{ op: "setStyle", style }]);
});
$("live-btns").addEventListener("click", (event) => {
  const which = (event.target as HTMLElement).closest<HTMLElement>("[data-live]")?.dataset.live;
  if (!which || !project) return;
  alive = which === "alive";
  draw();
});
$("formats").addEventListener("click", (event) => {
  const format = (event.target as HTMLElement).closest("button")?.dataset.format as FormatId | undefined;
  if (format && project && format !== project.format) void edit([{ op: "setFormat", format }]);
});

// ---------- versions ----------
const same = (a: Project, b: Project) => JSON.stringify(a) === JSON.stringify(b);

function thumb(p: Project) {
  const { width, height } = FORMATS[p.format];
  const pieces = p.pieces.flatMap((q) => {
    const asset = assetOf(q.assetId);
    return asset ? [{ ...q, asset }] : [];
  });
  return renderPicture({ width, height, background: p.background, style: p.style, pieces }, { grain: false, ids: `ver-${Math.random().toString(36).slice(2, 7)}` })
    .replace(`width="${width}" height="${height}"`, `height="64" width="${Math.round((64 * width) / height)}"`);
}

function showVersions() {
  const list = [...versions.values()].sort((a, b) => a.at.localeCompare(b.at));
  $("vlist").innerHTML = list.map((v) => {
    const current = project && same(v.project, project);
    return `<div class="ver${current ? " on" : ""}"><button type="button" class="vthumb" data-ver="${v.id}" title="Go back to ${v.name}">${thumb(v.project)}<span>${v.name}</span></button><button type="button" class="vdel" data-vdel="${v.id}" aria-label="Delete ${v.name}">✕</button></div>`;
  }).join("");
}

$("versions").addEventListener("click", async (event) => {
  const el = (event.target as HTMLElement).closest("button");
  if (!el) return;
  try {
    if (el.id === "new-card") {
      await send("project.startOver", {});
      say("Fresh card. Your last one is saved in Versions.");
    } else if (el.id === "save-version") {
      const r = await send<{ name: string }>("version.save", {});
      say(`Saved "${r.name}".`);
    } else if (el.dataset.ver) {
      const name = versions.get(el.dataset.ver)?.name ?? "that version";
      const r = await send<{ ok: boolean; error?: string }>("version.restore", { id: el.dataset.ver });
      say(r.ok ? `Back to ${name}. Undo to return.` : (r.error ?? ""));
    } else if (el.dataset.vdel) {
      await send("version.delete", { id: el.dataset.vdel });
    }
  } catch {
    say("One moment…");
  }
});

// ---------- library ----------
const thumbCache = new Map<string, string>();
const thumbOf = (a: Asset, style: Style) => {
  const key = `${style}:${a.id}`;
  if (!thumbCache.has(key)) thumbCache.set(key, assetThumb(a, style, 64, `lib-${a.id}`));
  return thumbCache.get(key)!;
};

function showLibrary() {
  if (!project) return;
  $("palette").hidden = true;
  // One library: what's being cut first, then what was cut in this chat
  // (newest first), then the starter pieces.
  const mine = [...generated.values()].filter((a) => !a.derivedFrom).reverse();
  const cutting = jobs.filter((j) => (j.status === "cutting" || j.status === "checking") && !j.replace && !j.place && !j.cast);
  $("lgrid").innerHTML =
    cutting.map((j) => `<div class="lit cutting"><span class="spin"></span><span>${esc(j.label)}</span></div>`).join("") +
    [...mine, ...STARTER].map((a) => `<button type="button" class="lit${a.source === "generated" ? " new" : ""}" data-asset="${a.id}" title="${esc(a.name)}">${thumbOf(a, project!.style)}<span>${esc(a.name)}</span></button>`).join("");
  $("library").hidden = false;
  $("app").classList.add("lib-open");
}
const closeLibrary = () => {
  $("library").hidden = true;
  $("app").classList.remove("lib-open");
};

/** Where a new piece goes, by its kind: backdrops span the picture, things that
 * stand go near the bottom, things that float or hang go in the upper third. */
function placeFor(a: Asset, at?: { x: number; y: number }): Piece {
  const { width: W, height: H } = size();
  const [, , vw, vh] = a.viewBox;
  const backdrop = a.tags.includes("backdrop");
  const stands = a.anchor[1] / vh > 0.8;
  const scale = backdrop ? (W * 1.05) / vw : (0.28 * H) / vh;
  const layer = backdrop ? 1 : 3;
  const x = at?.x ?? (backdrop ? W / 2 : W / 2 + (Math.random() - 0.5) * W * 0.3);
  const y = at?.y ?? (backdrop ? H * 0.8 : stands ? H * 0.86 : H * 0.28);
  return { id: `${a.id}-${Math.random().toString(36).slice(2, 7)}`, assetId: a.id, layer, x, y, scale, rot: 0, flipX: false, recolour: [], locked: false };
}

async function addAsset(id: string, at?: { x: number; y: number }) {
  const a = assetOf(id);
  if (!a) return;
  const piece = placeFor(a, at);
  await edit([{ op: "add", piece }]);
  select({ piece: piece.id, part: null });
}

$("library").addEventListener("click", (event) => {
  const el = (event.target as HTMLElement).closest("button");
  if (!el) return;
  if (el.hasAttribute("data-lclose")) return closeLibrary();
  if (el.id === "lcut-go") return void cutNew(($("lcut") as HTMLInputElement).value);
});

// Tap a thumbnail to add it; drag it onto the card to put it there.
let libDrag: { id: string; x0: number; y0: number; ghost?: HTMLElement; pointerId: number } | undefined;
$("lgrid").addEventListener("pointerdown", (event) => {
  const el = (event.target as HTMLElement).closest<HTMLElement>("[data-asset]");
  if (!el) return;
  event.preventDefault();
  libDrag = { id: el.dataset.asset!, x0: event.clientX, y0: event.clientY, pointerId: event.pointerId };
  el.setPointerCapture(event.pointerId);
});
$("lgrid").addEventListener("pointermove", (event) => {
  if (!libDrag || event.pointerId !== libDrag.pointerId) return;
  if (!libDrag.ghost && Math.hypot(event.clientX - libDrag.x0, event.clientY - libDrag.y0) > 6) {
    const ghost = document.createElement("div");
    ghost.className = "ghost";
    ghost.innerHTML = thumbOf(assetOf(libDrag.id)!, project!.style);
    document.body.append(ghost);
    libDrag.ghost = ghost;
  }
  if (libDrag.ghost) Object.assign(libDrag.ghost.style, { left: `${event.clientX - 32}px`, top: `${event.clientY - 32}px` });
});
const endLibDrag = (event: PointerEvent) => {
  if (!libDrag || event.pointerId !== libDrag.pointerId) return;
  const d = libDrag;
  libDrag = undefined;
  d.ghost?.remove();
  if (!d.ghost) return void addAsset(d.id);
  const r = stage.getBoundingClientRect();
  if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) return;
  // The drop point is where the piece's middle lands; place its anchor below it.
  const a = assetOf(d.id)!;
  const p = placeFor(a);
  const at = toCanvas(event.clientX, event.clientY);
  void addAsset(d.id, { x: at.x, y: at.y + (a.anchor[1] - a.viewBox[3] / 2) * p.scale });
};
$("lgrid").addEventListener("pointerup", endLibDrag);
$("lgrid").addEventListener("pointercancel", endLibDrag);

// ---------- templates and the opening hint ----------
/** The talking happens in the host's composer; the pill only points at it. */
let welcomeDismissed = false;
function showWelcome() {
  showHint();
}
let firstPaint: number | undefined;

function showTemplates() {
  closeLibrary();
  $("palette").hidden = true;
  $("tgrid").innerHTML = TEMPLATES.map((t, i) => {
    const p = t.build();
    const { width, height } = FORMATS[p.format];
    const svg = renderPicture({ width, height, background: p.background, style: p.style,
      pieces: p.pieces.flatMap((q) => { const a = assetOf(q.assetId); return a ? [{ ...q, asset: a }] : []; }) }, { grain: false, ids: `tpl${i}` })
      .replace(`width="${width}" height="${height}"`, `width="${Math.round((120 * width) / height)}" height="120"`);
    return `<button type="button" class="tpl" data-template="${t.id}" title="${t.blurb}">${svg}<b>${t.name}</b></button>`;
  }).join("");
  $("templates").hidden = false;
}
$("templates").addEventListener("click", async (event) => {
  const el = (event.target as HTMLElement).closest("button");
  if (!el) return;
  if (el.hasAttribute("data-tclose")) return void ($("templates").hidden = true);
  if (el.dataset.template) {
    welcomeDismissed = true;
    select({ piece: null, part: null });
    const r = await send<{ ok: boolean; error?: string }>("template.use", { id: el.dataset.template }).catch(() => ({ ok: false, error: "One moment…" }));
    if (!r.ok) say(r.error ?? "");
    $("templates").hidden = true;
    showWelcome();
  }
});
// ---------- put me in it ----------
const KINDS = ["adult", "teen", "child", "toddler", "baby", "dog", "cat", "pet"];
const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");

function showCast() {
  // No panel: the photos turn into dolls by themselves. Progress shows in the
  // pill, and a problem shows as a toast.
  $("castpanel").hidden = true;
  if (cast?.status === "failed" && cast.error) say(cast.error);
  showWork();
}
function showCastPanelUnused() {
  const panel = $("castpanel");
  if (!cast) {
    panel.hidden = true;
    return;
  }
  closeLibrary();
  $("palette").hidden = true;
  $("templates").hidden = true;
  welcomeDismissed = true;
  const head = `<div class="ptitle"><h3>Who's in your photo</h3><button type="button" class="ib sm" data-cast="dismiss" aria-label="Close">${icon("close", 16)}</button></div>`;
  if (cast.status === "reading") panel.innerHTML = `${head}<p class="pstatus"><span class="spin"></span> Looking at your photo…</p>`;
  else if (cast.status === "failed") panel.innerHTML = `${head}<p class="perr">${esc(cast.error ?? "That didn't work.")}</p><p class="hintline">Try another photo, with faces clear and facing the camera.</p>`;
  else if (cast.status === "cutting") panel.innerHTML = `${head}<p class="pstatus"><span class="spin"></span> Cutting ${cast.sheets.filter((x) => x.include).length} paper dolls… they'll appear in the picture.</p>`;
  else if (cast.status === "done") panel.innerHTML = `${head}<p class="pstatus ready">They're in the picture.</p><p class="hintline">Not quite you? Tap a doll (and tap again for a part, like the hair), then Pin and say what's off.</p><div class="prow"><button type="button" class="cta sm" data-cast="dismiss">Done</button></div>`;
  else {
    const sheets = castDraft ?? cast.sheets;
    panel.innerHTML = `${head}<p class="hintline">Here's who I found. Fix anything that's off, then cut. Your photo isn't used for anything else.</p>
      <div class="sheets">${sheets.map((x, i) => `<div class="sheet${x.include ? "" : " off"}" data-i="${i}">
        <div class="srow"><input type="checkbox" data-f="include" ${x.include ? "checked" : ""} aria-label="Include">
          <input class="slabel" data-f="label" value="${esc(x.label)}" aria-label="Name">
          <select data-f="kind" aria-label="Kind">${KINDS.map((k) => `<option${k === x.kind ? " selected" : ""}>${k}</option>`).join("")}</select></div>
        <div class="chips">${x.features.map((f, j) => `<span class="chip">${esc(f)}<button type="button" data-rm="${j}" aria-label="Remove ${esc(f)}">${icon("close", 12)}</button></span>`).join("")}
          <input class="addchip" data-f="add" placeholder="+ add (e.g. round glasses)"></div></div>`).join("")}</div>
      <div class="prow"><button type="button" data-cast="add">${icon("plus", 15)} Someone I missed</button><button type="button" class="cta sm" data-cast="cut">${icon("cut", 15)} Cut them</button></div>`;
  }
  panel.hidden = false;
}

$("castpanel").addEventListener("click", async (event) => {
  const el = event.target as HTMLElement;
  const act = el.closest<HTMLElement>("[data-cast]")?.dataset.cast;
  const card = el.closest<HTMLElement>(".sheet");
  if (el.dataset.rm !== undefined && card && castDraft) {
    castDraft[Number(card.dataset.i)]!.features.splice(Number(el.dataset.rm), 1);
    return showCast();
  }
  if (act === "dismiss") {
    castDraft = null;
    await send("cast.dismiss").catch(() => undefined);
  }
  if (act === "add" && castDraft) {
    castDraft.push({ id: `new-${Date.now()}`, label: "Someone", kind: "adult", features: [], include: true });
    showCast();
  }
  if (act === "cut" && castDraft) {
    const u = await send<{ ok: boolean; error?: string }>("cast.update", { sheets: castDraft }).catch(() => ({ ok: false, error: "One moment…" }));
    if (!u.ok) return say(u.error ?? "");
    const r = await send<{ ok: boolean; error?: string }>("cast.cut").catch(() => ({ ok: false, error: "One moment…" }));
    if (!r.ok) say(r.error ?? "");
  }
});
$("castpanel").addEventListener("change", (event) => {
  const el = event.target as HTMLInputElement;
  const card = el.closest<HTMLElement>(".sheet");
  if (!card || !castDraft) return;
  const x = castDraft[Number(card.dataset.i)]!;
  if (el.dataset.f === "include") x.include = el.checked;
  if (el.dataset.f === "label") x.label = el.value.trim() || x.label;
  if (el.dataset.f === "kind") x.kind = el.value;
  if (el.dataset.f === "add" && el.value.trim()) x.features.push(el.value.trim());
  showCast();
});
$("castpanel").addEventListener("keydown", (event) => {
  const el = event.target as HTMLInputElement;
  if (event.key === "Enter" && el.dataset.f === "add") el.blur();
});

// ---------- cutting new pieces ----------
async function cutNew(prompt: string, extra: { replace?: string; vary?: boolean; revise?: boolean } = {}) {
  prompt = prompt.trim();
  if (prompt.length < 2) return say("Say what to cut.");
  welcomeDismissed = true;
  const r = await send<{ ok: boolean; error?: string }>("cut.new", { prompt, ...extra }).catch(() => ({ ok: false, error: "One moment…" }));
  if (!r.ok) return say(r.error ?? "");
  ($("lcut") as HTMLInputElement).value = "";
  say(extra.replace ? "Cutting a new one; it swaps in when ready." : "Cutting it. It'll appear at the top of the library.");
  if (!extra.replace) showLibrary();
}
$("lcut").addEventListener("keydown", (event) => {
  if (event.key === "Enter") void cutNew(($("lcut") as HTMLInputElement).value);
});

// ---------- pins ----------
let pinning = false;
const STATUS_TEXT: Record<PinStatus, string> = {
  draft: "Not applied yet", queued: "Waiting…", cutting: "Cutting…", checking: "Checking…",
  ready: "Done: compare, then keep or undo", failed: "Didn't work", accepted: "Kept", undone: "Undone",
};
const busy = (p: Pin) => p.status === "queued" || p.status === "cutting" || p.status === "checking";

function startPinning() {
  pinning = true;
  $("app").classList.add("pinning");
  say(sel.piece === BG ? "Tap where on the background." : "Tap exactly where to fix: a piece, a part of it, or the background.");
}
function stopPinning() {
  pinning = false;
  $("app").classList.remove("pinning");
}

/** Canvas point → position in the stage wrapper (CSS px). */
function atPx([x, y]: [number, number]) {
  const r = stage.getBoundingClientRect(), w = wrap.getBoundingClientRect(), k = scaleK();
  return { left: r.left - w.left + x * k, top: r.top - w.top + y * k };
}

function targetLabel(pin: Pick<Pin, "pieceId" | "part">) {
  if (!pin.pieceId) return "The background";
  const piece = pieceById(pin.pieceId);
  const name = piece ? assetOf(piece.assetId)?.name ?? pin.pieceId : pin.pieceId;
  return pin.part ? `${name} › ${pin.part.replace(/-/g, " ")}` : name;
}

function showPins() {
  if (!project) return;
  const visible = pins.filter((p) => p.status !== "accepted" && p.status !== "undone");
  $("pinlayer").innerHTML = visible.map((p) => {
    const { left, top } = atPx(p.at);
    return `<button type="button" class="pin ${p.status}" data-pin="${p.id}" style="left:${left}px;top:${top}px" title="${targetLabel(p)}: ${p.note.replace(/"/g, "&quot;")}"><span class="pg">${busy(p) ? '<span class="spin"></span>' : p.status === "failed" ? "!" : p.status === "ready" ? "✓" : p.n}</span></button>`;
  }).join("");
  // Keep an open card in step with its pin.
  const open = $("pincard").dataset.pin;
  if (open && !$("pincard").hidden) {
    const pin = pins.find((p) => p.id === open);
    if (pin) showPinCard(pin);
    else closePinCard();
  }
  showWork();
}

/** Put the card beside what it's about (the piece, or the pin), never over it. */
function placeCard(at: [number, number], pieceId?: string | null) {
  const w = wrap.getBoundingClientRect();
  const card = $("pincard");
  const cw = 290, ch = Math.max(card.offsetHeight, 180);
  const el = pieceId ? pieceEl(pieceId) : null;
  const pt = atPx(at);
  const box = el ? el.getBoundingClientRect() : null;
  const left0 = box ? box.left - w.left : pt.left - 12, right0 = box ? box.right - w.left : pt.left + 12;
  const top0 = box ? box.top - w.top : pt.top - 30;
  // Right of it if there's room, else left of it, else below the frame's middle.
  let left = right0 + 12;
  if (left + cw > w.width - 8) left = left0 - cw - 12;
  if (left < 8) left = Math.max(8, Math.min(w.width - cw - 8, pt.left - cw / 2));
  card.style.left = `${left}px`;
  card.style.top = `${Math.min(Math.max(8, top0), w.height - ch - 8)}px`;
}

/** The note box for a new pin. */
function newPinCard(target: { pieceId: string | null; part: string | null }, at: [number, number]) {
  const card = $("pincard");
  card.dataset.pin = "";
  card.innerHTML = `<div class="ptarget">${icon("pin", 16)} ${targetLabel(target)}</div>
    <textarea id="pin-note" rows="3" placeholder="What should change? e.g. “fewer points on the antlers”"></textarea>
    <div class="prow"><button type="button" data-pc="cancel">Cancel</button><button type="button" class="cta sm" data-pc="save">Pin it</button></div>`;
  card.hidden = false;
  placeCard(at, target.pieceId);
  ($("pin-note") as HTMLTextAreaElement).focus();
  card.onclick = async (event) => {
    const act = (event.target as HTMLElement).closest<HTMLElement>("[data-pc]")?.dataset.pc;
    if (act === "cancel") return closePinCard();
    if (act === "save") {
      const note = ($("pin-note") as HTMLTextAreaElement).value.trim();
      if (!note) return say("Write what should change.");
      const r = await send<{ ok: boolean; error?: string }>("pin.add", { ...target, at, note }).catch(() => ({ ok: false, error: "One moment…" }));
      if (!r.ok) return say(r.error ?? "");
      closePinCard();
    }
  };
  ($("pin-note") as HTMLTextAreaElement).onkeydown = (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      (card.querySelector('[data-pc="save"]') as HTMLButtonElement).click();
    }
  };
}

/** The card for an existing pin. */
function showPinCard(pin: Pin) {
  const card = $("pincard");
  card.dataset.pin = pin.id;
  const comparing = pin.pieceId ? previewing.get(pin.pieceId) === pin.before : false;
  const body = pin.status === "draft"
    ? `<textarea id="pin-note" rows="3">${pin.note.replace(/</g, "&lt;")}</textarea>
       <div class="prow"><button type="button" data-pc="delete">Delete</button><button type="button" class="cta sm" data-pc="update">Save</button></div>`
    : `<p class="pnote">“${pin.note.replace(/</g, "&lt;")}”</p>
       <p class="pstatus ${pin.status}">${busy(pin) ? '<span class="spin"></span> ' : ""}${STATUS_TEXT[pin.status]}</p>
       ${pin.error ? `<p class="perr">${pin.error.replace(/</g, "&lt;")}</p>` : ""}
       ${pin.checker && pin.status === "ready" ? `<p class="pcheck">${pin.checker.replace(/</g, "&lt;")}</p>` : ""}
       ${pin.status === "ready" && pin.before ? `<div class="seg ba"><button type="button" data-pc="before" class="${comparing ? "on" : ""}">Before</button><button type="button" data-pc="after" class="${comparing ? "" : "on"}">After</button></div>` : ""}
       <div class="prow">${pin.status === "ready" ? `<button type="button" data-pc="undo">Undo</button><button type="button" class="cta sm" data-pc="accept">Keep it</button>`
         : pin.status === "failed" ? `<button type="button" data-pc="delete">Remove</button>` : `<button type="button" data-pc="close">Close</button>`}</div>`;
  card.innerHTML = `<div class="ptarget"><b>${pin.n}</b> ${targetLabel(pin)}<button type="button" class="ib sm pclose" data-pc="close" aria-label="Close">${icon("close", 16)}</button></div>${body}`;
  card.hidden = false;
  placeCard(pin.at, pin.pieceId);
  card.onclick = async (event) => {
    const act = (event.target as HTMLElement).closest<HTMLElement>("[data-pc]")?.dataset.pc;
    if (!act) return;
    const pinSend = async (name: string, args: unknown) => {
      const r = await send<{ ok: boolean; error?: string }>(name, args).catch(() => ({ ok: false, error: "One moment…" }));
      if (!r.ok) say(r.error ?? "");
      return r.ok;
    };
    if (act === "close") return closePinCard();
    if (act === "delete" && (await pinSend("pin.remove", { id: pin.id }))) return closePinCard();
    if (act === "update") {
      const note = ($("pin-note") as HTMLTextAreaElement).value.trim();
      if (note && (await pinSend("pin.update", { id: pin.id, note }))) closePinCard();
      return;
    }
    if ((act === "before" || act === "after") && pin.pieceId && pin.before) {
      if (act === "before") previewing.set(pin.pieceId, pin.before);
      else previewing.delete(pin.pieceId);
      draw();
      return showPinCard(pin);
    }
    if (act === "accept" || act === "undo") {
      if (pin.pieceId) previewing.delete(pin.pieceId);
      if (await pinSend(act === "accept" ? "pin.accept" : "pin.undo", { id: pin.id })) closePinCard();
      draw();
    }
  };
}
function closePinCard() {
  const card = $("pincard");
  const pin = pins.find((p) => p.id === card.dataset.pin);
  if (pin?.pieceId && previewing.has(pin.pieceId)) {
    previewing.delete(pin.pieceId);
    draw();
  }
  card.hidden = true;
  card.dataset.pin = "";
}
$("pinlayer").addEventListener("click", (event) => {
  const id = (event.target as HTMLElement).closest<HTMLElement>("[data-pin]")?.dataset.pin;
  const pin = pins.find((p) => p.id === id);
  if (pin) showPinCard(pin);
});

/** The bar under the card: pins waiting to be applied, work in progress, the agent thinking. */
function showWork() {
  const drafts = pins.filter((p) => p.status === "draft").length;
  const working = pins.filter(busy).length;
  const ready = pins.filter((p) => p.status === "ready").length;
  const finished = pins.filter((p) => ["accepted", "undone", "failed"].includes(p.status)).length;
  const cutting = jobs.filter((j) => j.status === "cutting" || j.status === "checking");
  const parts: string[] = [];
  if (cast?.status === "reading") parts.push(`<span class="chip busy"><span class="spin"></span> Looking at your photo…</span>`);
  if (thinking) parts.push(`<span class="chip busy"><span class="spin"></span> Thinking…</span>`);
  if (cutting.length) parts.push(`<span class="chip busy"><span class="spin"></span> ${cutting.length === 1 ? `Cutting ${esc(cutting[0]!.label.split(/[,.:;]/)[0]!.slice(0, 28))}…` : `Cutting ${cutting.length} pieces…`}</span>`);
  if (tidying) parts.push(`<span class="chip busy"><span class="spin"></span> Tidying the layout…</span>`);
  if (working) parts.push(`<span class="chip busy"><span class="spin"></span> Fixing ${working} pin${working > 1 ? "s" : ""}…</span>`);
  if (ready) parts.push(`<span class="chip ok">${icon("check", 14)} ${ready} ready to compare: tap ${ready > 1 ? "them" : "it"}</span>`);
  if (finished) parts.push(`<button type="button" class="link" data-wb="clear">Clear finished pins</button>`);
  if (drafts) parts.push(`<button type="button" class="cta sm" data-wb="apply">Apply ${drafts} fix${drafts > 1 ? "es" : ""}</button>`);
  $("workbar").innerHTML = parts.join("");
  $("workbar").hidden = parts.length === 0;
}
$("workbar").addEventListener("click", async (event) => {
  const act = (event.target as HTMLElement).closest<HTMLElement>("[data-wb]")?.dataset.wb;
  if (act === "apply") {
    const r = await send<{ ok: boolean; error?: string }>("pins.apply").catch(() => ({ ok: false, error: "One moment…" }));
    if (!r.ok) say(r.error ?? "");
  }
  if (act === "clear") await send("pins.clear").catch(() => undefined);
});

// ---------- the inside message ----------
const TONES = ["family", "friends", "clients", "coworkers"];
let insideTone = "family";
let insideDraft: string | null = null;
function showInside() {
  if (!project) return;
  closeLibrary();
  $("palette").hidden = true;
  $("templates").hidden = true;
  const text = insideDraft ?? project.cardInside ?? "";
  const preview = exporter.insidePreview(text || "Your message here");
  const options = suggestions?.status === "ready" ? suggestions.options : [];
  $("insidepanel").innerHTML = `<div class="ptitle"><h3>Inside the card</h3><button type="button" class="ib sm" data-in="close" aria-label="Close">${icon("close", 16)}</button></div>
    <div class="ipreview">${preview}</div>
    <textarea id="inside-text" rows="3" placeholder="Write a message, or get three to start from">${esc(text)}</textarea>
    <div class="chips">${TONES.map((t) => `<button type="button" class="chip${t === insideTone ? " on" : ""}" data-tone="${t}">${t}</button>`).join("")}
      <button type="button" data-in="suggest">${suggestions?.status === "writing" ? '<span class="spin"></span> Writing…' : `${icon("sparkles", 14)} Suggest three`}</button></div>
    ${options.map((o, i) => `<button type="button" class="iopt" data-opt="${i}">${esc(o)}</button>`).join("")}
    <div class="prow"><button type="button" data-in="close">Cancel</button><button type="button" class="cta sm" data-in="save">Save</button></div>`;
  $("insidepanel").hidden = false;
  $("app").classList.add("lib-open");
}
function openInside() {
  if (project?.format !== "card") return say("The inside message is for the card format.");
  insideDraft = null;
  showInside();
}
$("insidepanel").addEventListener("input", (event) => {
  if ((event.target as HTMLElement).id !== "inside-text") return;
  insideDraft = (event.target as HTMLTextAreaElement).value;
  const prev = $("insidepanel").querySelector(".ipreview");
  if (prev) prev.innerHTML = exporter.insidePreview(insideDraft || "Your message here");
});
$("insidepanel").addEventListener("click", async (event) => {
  const el = (event.target as HTMLElement).closest<HTMLElement>("button");
  if (!el) return;
  if (el.dataset.tone) {
    insideTone = el.dataset.tone;
    return showInside();
  }
  if (el.dataset.opt) {
    insideDraft = suggestions?.options[Number(el.dataset.opt)] ?? insideDraft;
    return showInside();
  }
  const act = el.dataset.in;
  if (act === "close") {
    $("insidepanel").hidden = true;
    $("app").classList.remove("lib-open");
  }
  if (act === "suggest") await send("card.suggest", { tone: insideTone }).catch(() => say("One moment…"));
  if (act === "save") {
    await edit([{ op: "setCardText", text: (insideDraft ?? project?.cardInside ?? "").trim() }]);
    $("insidepanel").hidden = true;
    $("app").classList.remove("lib-open");
    say("Saved inside the card. It's on page 2 of the print PDF.");
  }
});

// ---------- exports ----------
function exportMenu() {
  if (!project) return;
  const card = $("pincard");
  card.dataset.pin = "";
  const isCard = project.format === "card";
  card.innerHTML = `<div class="ptarget">Export<button type="button" class="ib sm pclose" data-x="close" aria-label="Close">${icon("close", 16)}</button></div>
    <button type="button" data-x="png">${icon("image", 16)} Picture <small>PNG</small></button>
    <button type="button" data-x="pdf" ${isCard ? "" : "disabled"}>${icon("print", 16)} Print card <small>${isCard ? "PDF · 5×7 with bleed" : "card format only"}</small></button>
    <button type="button" data-x="mp4">${icon("film", 16)} Moving card <small>MP4 · 8 s loop</small></button>
    ${kit.standalone ? "" : '<button type="button" class="link" data-x="chat">Post it in the chat instead</button>'}`;
  card.hidden = false;
  const btn = $("open-export").getBoundingClientRect(), w = wrap.getBoundingClientRect();
  card.style.left = `${Math.max(8, Math.min(w.width - 290, btn.left - w.left))}px`;
  card.style.top = "8px";
  card.onclick = (event) => {
    const x = (event.target as HTMLElement).closest<HTMLElement>("[data-x]")?.dataset.x;
    if (!x) return;
    closePinCard();
    if (x !== "close") void runExport(x as "png" | "pdf" | "mp4" | "chat");
  };
}
let exporting = false;
async function runExport(kind: "png" | "pdf" | "mp4" | "chat") {
  if (!project || exporting) return say("Still saving the last one…");
  exporting = true;
  (window as unknown as { __exporting: boolean }).__exporting = true;
  const p = project;
  const viaAgent = async (k: "png" | "pdf") => {
    await send("export.file", { kind: k }).catch(() => undefined);
    say("I'll post it in the chat in a moment.");
  };
  try {
    if (kind === "chat") return await viaAgent("png");
    say(kind === "mp4" ? "Making the video… 0%" : "Making it…");
    if (kind === "png") await exporter.exportPng(p, assetOf);
    if (kind === "pdf") await exporter.exportPdf(p, assetOf);
    if (kind === "mp4") await exporter.exportVideo(p, assetOf, (f) => say(`Making the video… ${Math.round(f * 100)}%`));
    say("Saved.");
  } catch (error) {
    const why = (error as Error).message;
    if (why === "declined") say("Not saved.");
    else if (why === "unsupported" && (kind === "png" || kind === "pdf")) await viaAgent(kind);
    else if (why === "unsupported") say("This app can't save videos from here yet.");
    else say(why);
  } finally {
    exporting = false;
    Object.assign(window, { __lastExport: { ...exporter.last }, __exporting: false });
  }
}
$("open-export").addEventListener("click", exportMenu);

// ---------- the pill's hint ----------
function showHint(text?: string) {
  const fresh = !history.canUndo && history.versions.length === 0 && !welcomeDismissed;
  const phone = window.innerWidth <= 640;
  $("hint").textContent = text ?? (kit.standalone ? "Local preview · Tap a piece to change it" : fresh && !phone
    ? "Tap a piece to change it, or describe a card below. Add a photo to put yourself in."
    : fresh ? "Tap a piece, or describe a card below" : "Tap a piece to change it");
}

// ---------- rail and drawer: one panel at a time ----------
const PANELS = ["library", "templates", "look", "versions", "castpanel", "insidepanel", "palette"];
const RAIL_OF: Record<string, string> = { library: "library", templates: "templates", look: "look", versions: "versions", insidepanel: "inside", palette: "background" };
const syncDrawer = () => {
  const open = PANELS.find((id) => !$(id).hidden);
  $("app").classList.toggle("drawer-open", Boolean(open));
  document.querySelectorAll<HTMLElement>("[data-rail]").forEach((b) => b.classList.toggle("on", Boolean(open) && RAIL_OF[open!] === b.dataset.rail));
};
const watch = new MutationObserver((records) => {
  // Only real show/hide changes count: re-hiding a hidden panel still makes a
  // record, and reacting to it redraws the panels, which loops.
  const changed = records.filter((r) => (r.oldValue !== null) !== (r.target as HTMLElement).hidden);
  if (!changed.length) return;
  for (const r of changed) {
    const el = r.target as HTMLElement;
    if (!el.hidden) for (const id of PANELS) if (id !== el.id && !$(id).hidden) $(id).hidden = true;
  }
  syncDrawer();
  requestAnimationFrame(() => { fit(); showSelection(); showPins(); });
});
for (const id of PANELS) watch.observe($(id), { attributes: true, attributeFilter: ["hidden"], attributeOldValue: true });
$("rail").addEventListener("click", (event) => {
  const id = (event.target as HTMLElement).closest<HTMLElement>("[data-rail]")?.dataset.rail;
  if (!id) return;
  if (id === "style") return $("stylecycle").click();
  const panel = id === "inside" ? "insidepanel" : id === "background" ? "palette" : id;
  if (!$(panel).hidden) return void ($(panel).hidden = true);
  if (id === "background") {
    select({ piece: BG, part: null });
    paletteFrom = null;
    return showPalette();
  }
  if (id === "library") showLibrary();
  else if (id === "templates") showTemplates();
  else if (id === "inside") openInside();
  else $(panel).hidden = false;
  if (id === "versions") showVersions();
});
document.querySelectorAll<HTMLElement>("[data-rclose]").forEach((b) => b.addEventListener("click", () => {
  const panel = b.closest<HTMLElement>(".panel");
  if (panel) panel.hidden = true;
}));

// ---------- history ----------
function showHistory() {
  const undo = document.querySelector<HTMLButtonElement>('[data-hist="undo"]');
  const redo = document.querySelector<HTMLButtonElement>('[data-hist="redo"]');
  if (undo) undo.disabled = !history.canUndo;
  if (redo) redo.disabled = !history.canRedo;
  showWelcome();
}
async function step(which: "undo" | "redo") {
  try {
    const r = await send<{ ok: boolean; error?: string }>(which);
    if (!r.ok) say(r.error ?? "");
  } catch {
    say("One moment…");
  }
}
$("history-btns").addEventListener("click", (event) => {
  const which = (event.target as HTMLElement).closest("button")?.dataset.hist as "undo" | "redo" | undefined;
  if (which) void step(which);
});

// ---------- actions ----------

$("actions").addEventListener("click", (event) => {
  const act = (event.target as HTMLElement).closest("button")?.dataset.act;
  if (sel.piece === BG) {
    if (act === "pin") return startPinning();
    if (act === "paper") return showPalette();
    return;
  }
  const piece = pieceById(sel.piece);
  if (!act || !piece) return;
  if (act === "more") {
    const menu = $("moremenu");
    menu.hidden = !menu.hidden;
    if (!menu.hidden) placeMenu(menu);
    return;
  }
  if (act !== "further" && act !== "closer") $("moremenu").hidden = true;
  if (act === "pin") return startPinning();
  if (act === "motion") {
    const now: MotionKind = piece.motion?.kind ?? (assetOf(piece.assetId) ? defaultMotion(assetOf(piece.assetId)!) : "none");
    const next = MOTIONS[(MOTIONS.indexOf(now) + 1) % MOTIONS.length]!;
    if (!alive) say("Motion shows when ▶ Alive is on.");
    return void edit([{ op: "setMotion", id: piece.id, kind: next }]);
  }
  if (act === "another") {
    const name = assetOf(piece.assetId)?.name ?? "piece";
    return void anotherCard(piece.id, name);
  }
  if (act === "lock") void send("lock", { id: piece.id, locked: !piece.locked }).catch(() => say("One moment…"));
  if (act === "duplicate") {
    const newId = `${piece.assetId}-${Math.random().toString(36).slice(2, 7)}`;
    void edit([{ op: "duplicate", id: piece.id, newId }]).then(() => select({ piece: newId, part: null }));
  }
  if (act === "delete") deleteSelected();
  if (act === "paper") {
    paletteFrom = null;
    showPalette();
  }
  if (act === "flip") void edit([{ op: "transform", id: piece.id, flipX: !piece.flipX }]);
  if (act === "further" || act === "closer") void edit([{ op: "setLayer", id: piece.id, layer: piece.layer + (act === "closer" ? 1 : -1) }]);
  if (act === "backward" || act === "forward") void edit([{ op: "reorder", id: piece.id, to: act }]);
});

showHistory();
new ResizeObserver(() => {
  fit();
  showSelection();
  showPins();
}).observe(wrap);
