// The paper renderer: geometry in, one SVG string out. Pure, so the scene
// draws with it and the agent rasterises the same output (resvg) for the
// checker and the chat-only fallback. Only SVG 1.1 features resvg supports.
//
// Styles share the geometry and differ only here:
// - shadowbox:    layered cut paper with depth shadows (the main look)
// - construction: flat construction paper, hand-cut wobbly edges, fibre (South Park)
// - mixed:        mixed-media collage: printed papers, white cut borders, tape
// - gouache:      painted-paper cut-outs with brush streaks (Matisse)
import { PAPER_COLOURS, isPaper, type PaperToken } from "./palette.ts";
import { defaultMotion, LOOP, type MotionKind, motionAnimation, motionAt, snowAt, snowLive } from "./motion.ts";
import type { Asset, Paper, Part } from "./types.ts";

export const STYLES = ["shadowbox", "construction", "mixed", "gouache"] as const;
export type Style = (typeof STYLES)[number];

/** One placed piece, as the renderer needs it. */
export type Placed = {
  id: string;
  asset: Asset;
  /** Where the asset's anchor sits, in canvas units. */
  x: number;
  y: number;
  /** Canvas units per asset unit. */
  scale: number;
  /** Extra horizontal stretch; default 1. */
  stretch?: number;
  rot?: number;
  flipX?: boolean;
  /** 0 = back, 4 = front. */
  layer: number;
  /** Idle motion; undefined means the default for what the piece is. */
  motion?: { kind: MotionKind; amount: number };
  /** Recolour rules, applied in order: in `part` (or the whole piece), paper
   * `from` becomes `to`. Rules keep small details (an eye on a head). */
  recolour?: Recolour[];
};

export type Recolour = { part?: string; from: Paper; to: Paper };

/** The paper a shape ends up with after a piece's recolour rules. */
export const paperAfter = (rules: Recolour[] | undefined, part: string, paper: Paper) => {
  let out = paper;
  for (const r of rules ?? []) if ((r.part === undefined || r.part === part) && r.from === out) out = r.to;
  return out;
};

export type Picture = {
  width: number;
  height: number;
  background: Paper;
  style: Style;
  pieces: Placed[];
  /** Falling snow over the picture. */
  snow?: boolean;
};

export type RenderOptions = {
  /** Add data-piece / data-part attributes for hit-testing in the scene. */
  interactive?: boolean;
  /** Draw paper grain over everything. */
  grain?: boolean;
  /** Prefix for every id this SVG defines, so several SVGs can share a page. */
  ids?: string;
  /** Motion: "live" animates in the browser; a number is a still frame at that
   * many seconds (for video); absent is the picture at rest. */
  motion?: "live" | number;
  /** Extra paper around the edges, in canvas units (print bleed). */
  bleed?: number;
};

/** Give every id in an SVG string a prefix, and point its references at them. */
const prefixIds = (svg: string, prefix: string) =>
  svg.replace(/ id="([^"]+)"/g, ` id="${prefix}-$1"`).replace(/url\(#([^)]+)\)/g, `url(#${prefix}-$1)`);

export const LAYERS = 5;

// ---------- small helpers ----------

const hexToRgb = (hex: string) => {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255] as const;
};
const rgbToHex = (r: number, g: number, b: number) =>
  `#${[r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("")}`;

/** Darken (k < 1) or lighten toward white (k > 1). */
const shade = (hex: string, k: number) => {
  const [r, g, b] = hexToRgb(hex);
  return k <= 1 ? rgbToHex(r * k, g * k, b * k) : rgbToHex(r + (255 - r) * (k - 1), g + (255 - g) * (k - 1), b + (255 - b) * (k - 1));
};

/** Push a colour away from grey (k > 1 saturates). */
const saturate = (hex: string, k: number) => {
  const [r, g, b] = hexToRgb(hex);
  const grey = 0.3 * r + 0.59 * g + 0.11 * b;
  return rgbToHex(grey + (r - grey) * k, grey + (g - grey) * k, grey + (b - grey) * k);
};

const base = (paper: Paper) => (isPaper(paper) ? PAPER_COLOURS[paper] : "#ff00ff");

/** A stable small hash in 0..1 for per-piece variation. */
const hash = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967295;
};

const numbers = (d: string) => (d.match(/-?\d*\.?\d+(?:e-?\d+)?/gi) ?? []).map(Number);

/** The points that bound an absolute-command path (M L H V C S Q T A Z):
 * end points and control points, and for an arc its reach (mid ± radii). */
export function pathPoints(d: string): [number, number][] {
  const tokens = d.match(/[MLHVCSQTAZ]|-?\d*\.?\d+(?:e-?\d+)?/gi) ?? [];
  const pts: [number, number][] = [];
  let cmd = "", i = 0, cx = 0, cy = 0;
  const num = () => Number(tokens[i++]);
  while (i < tokens.length) {
    if (/[A-Z]/i.test(tokens[i]!)) cmd = tokens[i++]!.toUpperCase();
    if (cmd === "Z") continue;
    const take = { M: 2, L: 2, T: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, A: 7 }[cmd] ?? 2;
    if (i + take > tokens.length) break;
    if (cmd === "H") { cx = num(); pts.push([cx, cy]); continue; }
    if (cmd === "V") { cy = num(); pts.push([cx, cy]); continue; }
    if (cmd === "A") {
      const rx = num(), ry = num(); num(); num(); num();
      const x = num(), y = num();
      const mx = (cx + x) / 2, my = (cy + y) / 2;
      pts.push([mx - rx, my], [mx + rx, my], [mx, my - ry], [mx, my + ry], [x, y]);
      cx = x; cy = y;
      continue;
    }
    for (let k = 0; k < take; k += 2) pts.push([num(), num()]);
    [cx, cy] = pts.at(-1)!;
  }
  return pts;
}

/** Bounding box of an absolute-command path. */
export const roughBox = (d: string) => {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of pathPoints(d)) {
    x0 = Math.min(x0, x); x1 = Math.max(x1, x);
    y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
};

const partBox = (part: Part) => {
  const boxes = part.shapes.map((s) => roughBox(s.d));
  const x0 = Math.min(...boxes.map((b) => b.x0)), y0 = Math.min(...boxes.map((b) => b.y0));
  const x1 = Math.max(...boxes.map((b) => b.x1)), y1 = Math.max(...boxes.map((b) => b.y1));
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
};

/** The box around parts as drawn, with each part's own matrix applied. */
export const boxOf = (parts: Part[]) => {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const part of parts) {
    const b = partBox(part), m = part.matrix ?? [1, 0, 0, 1, 0, 0];
    for (const [x, y] of [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]] as const) {
      const X = m[0] * x + m[2] * y + m[4], Y = m[1] * x + m[3] * y + m[5];
      x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, Y); y1 = Math.max(y1, Y);
    }
  }
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
};

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

// ---------- per-style colour ----------

/** The solid colour a paper is in this style. */
const colourIn = (paper: Paper, style: Style) => {
  const c = base(paper);
  if (style === "construction") return String(paper).startsWith("skin") ? c : saturate(c, 1.35);
  if (style === "gouache") return String(paper).startsWith("skin") ? c : saturate(shade(c, 1.04), 1.25);
  return c;
};

// ---------- mixed media: printed papers ----------

type Print = "newsprint" | "halftone" | "stripes" | "gingham" | "ruled" | "speckle" | "solid";

const PRINT: Partial<Record<PaperToken, Print>> = {
  snow: "newsprint", cream: "newsprint",
  kraft: "speckle", cocoa: "speckle", bark: "speckle",
  cranberry: "halftone", berry: "halftone", rose: "halftone", blush: "halftone",
  tangerine: "stripes", mustard: "stripes", gold: "stripes",
  moss: "gingham", pine: "gingham", spruce: "gingham", mint: "gingham",
  sky: "ruled", denim: "ruled", plum: "speckle", midnight: "speckle",
};

const printOf = (paper: Paper): Print => (isPaper(paper) ? (PRINT[paper] ?? "solid") : "solid");

/** One <pattern> per paper used (in each piece's own units, so prints scale with it). */
function printPattern(paper: Paper) {
  const c = base(paper);
  const id = `pr-${paper}`;
  const p = (size: number, body: string, rot = 0) =>
    `<pattern id="${id}" patternUnits="userSpaceOnUse" width="${size}" height="${size}"${rot ? ` patternTransform="rotate(${rot})"` : ""}><rect width="${size}" height="${size}" fill="${c}"/>${body}</pattern>`;
  switch (printOf(paper)) {
    case "newsprint": {
      // Columns of grey "text" lines with ragged ends.
      const lines = Array.from({ length: 8 }, (_, i) => {
        const w = 26 + ((i * 37) % 14);
        return `<rect x="2" y="${2 + i * 4}" width="${w}" height="1.6" fill="#6f6a62" opacity=".55"/><rect x="${w + 6}" y="${2 + i * 4}" width="${40 - w}" height="1.6" fill="#6f6a62" opacity=".55"/>`;
      }).join("");
      return p(48, `${lines}<rect x="0" y="34" width="48" height="3" fill="#6f6a62" opacity=".7"/>`, -3);
    }
    case "halftone":
      return p(7, `<circle cx="1.75" cy="1.75" r="1.5" fill="${shade(c, 0.72)}"/><circle cx="5.25" cy="5.25" r="1.5" fill="${shade(c, 0.72)}"/>`, 18);
    case "stripes":
      return p(10, `<rect width="10" height="4" fill="${shade(c, 1.35)}"/>`, 40);
    case "gingham":
      return p(12, `<rect width="6" height="12" fill="${shade(c, 1.4)}" opacity=".55"/><rect width="12" height="6" fill="${shade(c, 1.4)}" opacity=".55"/>`);
    case "ruled":
      return p(9, `<rect y="7" width="9" height=".9" fill="${shade(c, 0.7)}" opacity=".7"/>`);
    case "speckle":
      return p(16, [[3, 4], [11, 2], [7, 10], [14, 13], [2, 14], [9, 6]].map(([x, y], i) =>
        `<circle cx="${x}" cy="${y}" r="${0.6 + (i % 3) * 0.35}" fill="${shade(c, i % 2 ? 0.7 : 1.3)}"/>`).join(""));
    default:
      return p(10, "");
  }
}

// ---------- defs ----------

function defs(style: Style, grain: boolean, papers: Set<Paper>) {
  const out: string[] = [];
  for (let l = 0; l < LAYERS; l++) {
    // Depth: shadow-box layers stand off the backing; the others lie flat.
    const s = {
      shadowbox: { dy: 1.2 + l * 1.6, blur: 1.4 + l * 1.1, a: 0.28 + l * 0.05 },
      construction: { dy: 1.1, blur: 0.35, a: 0.4 },
      mixed: { dy: 1.4, blur: 1.2, a: 0.25 },
      gouache: { dy: 0.8, blur: 1.6, a: 0.14 },
    }[style];
    out.push(`<filter id="sh${l}" x="-20%" y="-20%" width="140%" height="150%">` +
      `<feGaussianBlur in="SourceAlpha" stdDeviation="${s.blur}"/>` +
      `<feOffset dy="${s.dy}" dx="${s.dy * 0.35}"/>` +
      `<feComponentTransfer><feFuncA type="linear" slope="${s.a}"/></feComponentTransfer>` +
      `<feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge></filter>`);
  }
  if (style === "construction") {
    // Hand-cut: a slow wobble on the edge, then thick paper fibre inside it.
    for (const seed of [2, 9]) {
      out.push(`<filter id="cut${seed}" x="-8%" y="-8%" width="116%" height="116%">` +
        `<feTurbulence type="fractalNoise" baseFrequency="0.04" numOctaves="1" seed="${seed}" result="w"/>` +
        `<feDisplacementMap in="SourceGraphic" in2="w" scale="3.2" xChannelSelector="R" yChannelSelector="G" result="cut"/>` +
        `<feTurbulence type="fractalNoise" baseFrequency="0.7 0.35" numOctaves="2" seed="${seed + 20}" result="f"/>` +
        `<feColorMatrix in="f" type="matrix" values="0.35 0 0 0 0.68  0.35 0 0 0 0.68  0.35 0 0 0 0.68  0 0 0 0 1" result="g"/>` +
        `<feBlend in="cut" in2="g" mode="multiply" result="m"/>` +
        `<feComposite in="m" in2="cut" operator="in"/></filter>`);
    }
  }
  if (style === "mixed") {
    // A clean white border, as if cut out of a magazine with a margin.
    out.push(`<filter id="margin" x="-10%" y="-10%" width="120%" height="120%">` +
      `<feMorphology in="SourceAlpha" operator="dilate" radius="2.2" result="d"/>` +
      `<feFlood flood-color="#fbf8f2"/><feComposite in2="d" operator="in"/></filter>`);
    for (const paper of papers) out.push(printPattern(paper));
  }
  if (style === "gouache") {
    // Painted paper: long brush streaks, and a soft scissor wobble.
    for (const seed of [4, 13]) {
      out.push(`<filter id="paint${seed}" x="-8%" y="-8%" width="116%" height="116%">` +
        `<feTurbulence type="fractalNoise" baseFrequency="0.025" numOctaves="1" seed="${seed}" result="w"/>` +
        `<feDisplacementMap in="SourceGraphic" in2="w" scale="2.4" xChannelSelector="R" yChannelSelector="G" result="cut"/>` +
        `<feTurbulence type="fractalNoise" baseFrequency="0.006 0.22" numOctaves="3" seed="${seed + 30}" result="b"/>` +
        `<feColorMatrix in="b" type="matrix" values="0.55 0 0 0 0.62  0.55 0 0 0 0.62  0.55 0 0 0 0.62  0 0 0 0 1" result="g"/>` +
        `<feBlend in="cut" in2="g" mode="multiply" result="m"/>` +
        `<feComposite in="m" in2="cut" operator="in"/></filter>`);
    }
  }
  if (grain) {
    const slope = { shadowbox: 0.1, construction: 0.14, mixed: 0.12, gouache: 0.08 }[style];
    out.push(`<filter id="grain" x="0" y="0" width="100%" height="100%">` +
      `<feTurbulence type="fractalNoise" baseFrequency="0.75" numOctaves="3" seed="7"/>` +
      `<feColorMatrix type="saturate" values="0"/>` +
      `<feComponentTransfer><feFuncA type="linear" slope="${slope}"/></feComponentTransfer></filter>`);
  }
  return `<defs>${out.join("")}</defs>`;
}

// ---------- pieces ----------

/** A piece's SVG transform. Exported so the scene's live drag preview and
 * the final render are the same maths. */
export function pieceTransform(p: Pick<Placed, "id" | "x" | "y" | "scale" | "stretch" | "rot" | "flipX"> & { asset: Pick<Asset, "anchor"> }, style: Style) {
  const [ax, ay] = p.asset.anchor;
  const flip = p.flipX ? -1 : 1;
  const h = hash(p.id);
  // Collage styles are glued by hand: never quite straight.
  const tilt = style === "mixed" ? (h - 0.5) * 6 : style === "construction" ? (h - 0.5) * 2 : 0;
  return `translate(${p.x} ${p.y}) rotate(${(p.rot ?? 0) + tilt}) scale(${p.scale * (p.stretch ?? 1) * flip} ${p.scale}) translate(${-ax} ${-ay})`;
}

function piece(p: Placed, style: Style, interactive: boolean, motion?: "live" | number) {
  const h = hash(p.id);
  const transform = pieceTransform(p, style);
  const paperOf = (part: Part, s: { paper: Paper }) => paperAfter(p.recolour, part.name, s.paper);
  const small = (part: Part) => {
    const b = partBox(part);
    return Math.min(b.w, b.h) * p.scale < 14;
  };

  const placed = (part: Part, svg: string) => (part.matrix ? `<g transform="matrix(${part.matrix.map((n) => n.toFixed(4)).join(" ")})">${svg}</g>` : svg);
  const parts = p.asset.parts.map((part, i) => placed(part, (() => {
    const attr = interactive ? ` data-part="${esc(part.name)}"` : "";
    const photo = p.asset.photos?.[part.name];
    if (photo && p.asset.photoExact) {
      const b = partBox(part);
      return `<g${attr}><image href="${photo}" x="${b.x0.toFixed(1)}" y="${b.y0.toFixed(1)}" width="${b.w.toFixed(1)}" height="${b.h.toFixed(1)}" preserveAspectRatio="none"/></g>`;
    }
    if (photo?.startsWith("data:image/png")) {
      // A head cut out of a photo (transparent PNG with its own paper edge):
      // placed over the part's area, a little larger, never framed.
      const b = partBox(part);
      const g = 0.18;
      return `<g${attr}><image href="${photo}" x="${(b.x0 - b.w * g / 2).toFixed(1)}" y="${(b.y0 - b.h * g * 0.7).toFixed(1)}" width="${(b.w * (1 + g)).toFixed(1)}" height="${(b.h * (1 + g)).toFixed(1)}" preserveAspectRatio="xMidYMax meet"/></g>`;
    }
    if (photo) {
      // A photo glued in: a white cut-paper edge, then the photo clipped to the part.
      const b = partBox(part);
      const clip = `ph${Math.floor(hash(`${p.id}:${part.name}`) * 1e9)}`;
      const d = part.shapes.map((sh) => sh.d).join(" ");
      return `<g${attr}><path d="${d}" fill="#fbf8f2" stroke="#fbf8f2" stroke-width="${(5 / p.scale).toFixed(2)}" stroke-linejoin="round"/>` +
        `<clipPath id="${clip}"><path d="${d}"/></clipPath>` +
        `<image href="${photo}" x="${b.x0.toFixed(1)}" y="${b.y0.toFixed(1)}" width="${b.w.toFixed(1)}" height="${b.h.toFixed(1)}" preserveAspectRatio="xMidYMid slice" clip-path="url(#${clip})"/></g>`;
    }
    if (style === "shadowbox") {
      const shapes = part.shapes.map((s) => {
        const fill = colourIn(paperOf(part, s), style);
        return `<path d="${s.d}" fill="${fill}" fill-rule="evenodd" stroke="${shade(fill, 0.82)}" stroke-width="${0.7 / p.scale}"/>`;
      }).join("");
      return `<g${attr}>${shapes}</g>`;
    }
    if (style === "construction" || style === "gouache") {
      const shapes = part.shapes.map((s) => `<path d="${s.d}" fill="${colourIn(paperOf(part, s), style)}" fill-rule="evenodd"/>`).join("");
      const seed = style === "construction" ? (hash(p.id + part.name) > 0.5 ? 2 : 9) : (hash(p.id + part.name) > 0.5 ? 4 : 13);
      if (small(part)) return `<g${attr}>${shapes}</g>`;
      return `<g${attr} filter="url(#${style === "construction" ? "cut" : "paint"}${seed})">${shapes}</g>`;
    }
    // mixed: each part is a scrap cut from a printed paper, with a white
    // margin, glued a little off.
    const b = partBox(part);
    const jitter = small(part) ? 0 : (hash(`${p.id}:${part.name}`) - 0.5) * 5;
    const fills = part.shapes.map((s) => {
      const paper = paperOf(part, s);
      const fill = small(part) || printOf(paper) === "solid" ? base(paper) : `url(#pr-${paper})`;
      return `<path d="${s.d}" fill="${fill}" fill-rule="evenodd"/>`;
    }).join("");
    const margin = small(part) ? "" : `<g filter="url(#margin)">${part.shapes.map((s) => `<path d="${s.d}" fill-rule="evenodd"/>`).join("")}</g>`;
    void i;
    return `<g${attr} transform="rotate(${jitter.toFixed(2)} ${b.cx.toFixed(1)} ${b.cy.toFixed(1)})">${margin}${fills}</g>`;
  })())).join("");

  // Mixed: a strip of masking tape across the top of front pieces.
  let tape = "";
  if (style === "mixed" && p.layer >= 2 && h > 0.35) {
    const boxes = p.asset.parts.map(partBox);
    const top = Math.min(...boxes.map((b) => b.y0));
    const cx = (Math.min(...boxes.map((b) => b.x0)) + Math.max(...boxes.map((b) => b.x1))) / 2;
    const w = 34 / p.scale * 1.2, ht = 11 / p.scale * 1.2;
    tape = `<rect x="${(cx - w / 2).toFixed(1)}" y="${(top - ht / 2).toFixed(1)}" width="${w.toFixed(1)}" height="${ht.toFixed(1)}" fill="#efe6c8" opacity=".78" transform="rotate(${((h - 0.5) * 24).toFixed(1)} ${cx.toFixed(1)} ${top.toFixed(1)})"/>`;
  }

  const attr = interactive ? ` data-piece="${esc(p.id)}"` : "";
  const kind = p.motion?.kind ?? defaultMotion(p.asset);
  const amount = p.motion?.amount ?? 1;
  let inner = `${parts}${tape}`;
  if (motion !== undefined && kind !== "none") {
    inner = motion === "live"
      ? `<g>${motionAnimation(kind, amount, p.asset.anchor, h)}${inner}</g>`
      : `<g transform="${motionAt(kind, amount, p.asset.anchor, motion + h * LOOP)}">${inner}</g>`;
  }
  return `<g${attr} transform="${transform}">${inner}</g>`;
}

/** Render a picture to an SVG document string. */
export function renderPicture(pic: Picture, options: RenderOptions = {}) {
  const { interactive = false, grain = true, ids, motion, bleed = 0 } = options;
  const { width: w, height: h, style } = pic;
  const papers = new Set<Paper>(pic.pieces.flatMap((p) => p.asset.parts.flatMap((part) =>
    part.shapes.map((s) => paperAfter(p.recolour, part.name, s.paper)))));
  papers.add(pic.background);
  const layers = Array.from({ length: LAYERS }, (_, l) =>
    pic.pieces.filter((p) => Math.max(0, Math.min(LAYERS - 1, p.layer)) === l));
  const body = layers.map((ps, l) =>
    ps.length ? `<g data-layer="${l}"${typeof motion === "number" ? ` transform="translate(${((l - 2) * 3 * Math.sin((2 * Math.PI * motion) / LOOP)).toFixed(2)} 0)"` : ""}><g filter="url(#sh${l})">${ps.map((p) => piece(p, style, interactive, motion)).join("")}</g></g>` : "").join("");
  const snow = !pic.snow ? "" : motion === "live" ? snowLive(w, h) : snowAt(w, h, typeof motion === "number" ? motion : 0);
  const bgFill = style === "mixed" && printOf(pic.background) !== "solid" ? `url(#pr-${pic.background})` : colourIn(pic.background, style);
  const b = bleed;
  const full = `x="${-b}" y="${-b}" width="${w + 2 * b}" height="${h + 2 * b}"`;
  const grainRect = grain ? `<rect ${full} filter="url(#grain)" pointer-events="none"/>` : "";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-b} ${-b} ${w + 2 * b} ${h + 2 * b}" width="${w + 2 * b}" height="${h + 2 * b}">` +
    `${defs(style, grain, papers)}<rect ${full} fill="${bgFill}"/>${body}${snow}${grainRect}</svg>`;
  return ids ? prefixIds(svg, ids) : svg;
}

/** A small square of one paper, drawn in a style (for the palette). */
export function swatch(paper: Paper, style: Style, size = 36, ids = `sw-${paper}`) {
  const asset: Asset = {
    id: `swatch-${paper}`, name: paper, tags: [], source: "starter", viewBox: [0, 0, 100, 100], anchor: [50, 50],
    parts: [{ name: "sheet", shapes: [{ d: "M8,8 L92,8 L92,92 L8,92 Z", paper }] }],
  };
  return renderPicture({ width: 100, height: 100, background: "snow", style, pieces: [{ id: asset.id, asset, x: 50, y: 50, scale: 1, layer: 1 }] }, { grain: false, ids })
    .replace('width="100" height="100"', `width="${size}" height="${size}"`);
}

/** A thumbnail of one asset on a transparent card, in a style. */
export function assetThumb(asset: Asset, style: Style, size = 72, ids = `th-${asset.id}`) {
  const [, , vw, vh] = asset.viewBox;
  const k = Math.min(180 / vw, 180 / vh);
  const svg = renderPicture({
    width: 200, height: 200, background: "snow", style,
    pieces: [{ id: asset.id, asset, x: 100 + (asset.anchor[0] - vw / 2) * k, y: 100 + (asset.anchor[1] - vh / 2) * k, scale: k, layer: 2 }],
  }, { grain: false, ids });
  return svg.replace('width="200" height="200"', `width="${size}" height="${size}"`).replace(/<rect x="0" y="0" width="200" height="200" fill="[^"]+"\/>/, "");
}
