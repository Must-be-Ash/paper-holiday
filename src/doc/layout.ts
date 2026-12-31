// The layout arranger: puts a picture's pieces into a card-like composition,
// in code, the same way every time. The model picks what goes in; this
// decides where. Sky up top, the setting big and standing on one ground line,
// the subjects (paper dolls, characters) large in a front row, props in the
// gaps. Locked pieces never move.
import { roughBox } from "../paper/render.ts";
import type { Asset } from "../paper/types.ts";
import { FORMATS } from "./formats.ts";
import type { Op } from "./ops.ts";
import type { Piece, Project } from "./types.ts";

type Role = "sky" | "backdrop" | "ground" | "setting" | "subject" | "prop";
type Item = { piece: Piece; asset: Asset; role: Role; w: number; h: number; ax: number; top: number };

/** The drawn extent of an asset (its shapes, not its viewBox), in asset units. */
function extent(a: Asset) {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const part of a.parts) for (const s of part.shapes) {
    const b = roughBox(s.d);
    x0 = Math.min(x0, b.x0); y0 = Math.min(y0, b.y0); x1 = Math.max(x1, b.x1); y1 = Math.max(y1, b.y1);
  }
  return { w: x1 - x0, h: y1 - y0, cx: (x0 + x1) / 2, top: y0 };
}

const SUBJECT = /doll|person|people|elf|santa|snowman|child|kid|family|dog|cat|pet|puppy|reindeer|fox|penguin|bear|mime|character|couple|bride|groom|man\b|woman|boy|girl|baby|mom|dad|grand|friend|astronaut|doctor|chef|teacher|dancer|player|animal|bird|bunny|rabbit|owl|unicorn|dragon|monster|robot/i;
/** Ground the model cut: it spans the card's width like the library's hills. */
const GROUND = /\b(ground|lawn|grass|meadow|field|sand|beach|shore|shoreline|ocean|sea|lake|water|waves|river|floor|carpet|rug|desert|road|street|sidewalk|path|hills?|snow ?bank|tabletop|countertop|ice|dunes?)\b/i;
/** Words and signs belong up top, where they're read. */
const SIGN = /banner|sign\b|lettering|garland|bunting|streamer|pennant|title|greeting/i;

function roleOf(p: Piece, a: Asset): Role {
  const words = `${a.name} ${a.tags.join(" ")}`;
  if (a.tags.includes("backdrop")) return a.source === "generated" && GROUND.test(a.name) && !/sky/i.test(a.name) ? "ground" : "backdrop";
  if (p.id.startsWith("doll-")) return "subject";
  if (SIGN.test(a.name)) return "sky";
  if (GROUND.test(a.name) && !SUBJECT.test(a.name)) return "ground";
  const floats = a.anchor[1] < a.viewBox[3] * 0.75;
  if (p.layer === 0 || (floats && /star|moon|sun|light|firework|confetti|snowflake|lantern|bunting|garland|cloud|bird|plane/i.test(words))) return "sky";
  if (SUBJECT.test(a.name) && p.layer >= 3) return "subject";
  const e = extent(a);
  const tall = e.h * p.scale;
  if (p.layer <= 2 || tall > 0) {
    // Buildings, landmarks, trees and vehicles big enough to be scenery.
    if (/tower|bridge|arc|skyline|building|house|cottage|cabin|church|castle|tree|forest|mountain|street|hill|palace|temple|monument|windmill|city|ladies|row|shop|café|cafe|market|car|tram|trolley|bus|train|boat|ship|sleigh|truck|vehicle|lamppost|ferris/i.test(words)) return "setting";
  }
  return p.layer <= 2 ? "setting" : "prop";
}

/** Ops that arrange the picture. */
export function arrange(project: Project, assetOf: (id: string) => Asset | undefined): Op[] {
  const { width: W, height: H } = FORMATS[project.format];
  const items: Item[] = [];
  for (const p of project.pieces) {
    const a = assetOf(p.assetId);
    if (!a) continue;
    const e = extent(a);
    items.push({ piece: p, asset: a, role: roleOf(p, a), w: e.w, h: e.h, ax: a.anchor[0] - e.cx, top: a.anchor[1] - e.top });
  }
  const ops: Op[] = [];
  const move = (it: Item, x: number, y: number, scale: number, layer?: number) => {
    if (it.piece.locked) return;
    ops.push({ op: "transform", id: it.piece.id, x: Math.round(x), y: Math.round(y), scale: Number(scale.toFixed(4)) });
    if (layer !== undefined && layer !== it.piece.layer) ops.push({ op: "setLayer", id: it.piece.id, layer });
  };

  const horizon = H * 0.64; // where the setting stands
  const front = H * 0.965; // where the subjects stand
  const byX = (a: Item, b: Item) => a.piece.x - b.piece.x;

  // Setting: big, standing on the horizon, spread across the width, tallest at the back.
  const setting = items.filter((i) => i.role === "setting").sort(byX);
  if (setting.length) {
    const want = setting.map((i) => Math.min(Math.max(i.h * i.piece.scale, H * 0.3), H * 0.5));
    const widths = setting.map((i, k) => (want[k]! / i.h) * i.w);
    const fit = Math.min(1, (W * 1.08) / widths.reduce((a, b) => a + b, 0));
    const tallest = Math.max(...want);
    let x = (W - widths.reduce((a, b) => a + b * fit, 0)) / 2;
    setting.forEach((it, k) => {
      const h = Math.max(want[k]! * fit, H * 0.22);
      const scale = h / it.h;
      const w = it.w * scale;
      // Slightly staggered baselines read as depth; the tallest sit furthest back.
      const back = want[k]! >= tallest * 0.85;
      move(it, x + w / 2 + it.ax * scale, horizon + (back ? 0 : H * 0.03), scale, back ? 1 : 2);
      x += w;
    });
  }

  // Subjects: large, front row, side by side, centred.
  const subjects = items.filter((i) => i.role === "subject").sort(byX);
  if (subjects.length) {
    const base = subjects.map((i) => (i.piece.id.startsWith("doll-") && /dog|cat|pet|retriever|puppy/i.test(i.asset.name) ? 0.3 : 0.42));
    let hs = base.map((b) => b * H);
    let ws = subjects.map((i, k) => (hs[k]! / i.h) * i.w);
    const room = W * 0.92;
    const total = ws.reduce((a, b) => a + b, 0) * 0.92;
    if (total > room) {
      const k = room / total;
      hs = hs.map((h) => h * k);
      ws = ws.map((w) => w * k);
    }
    const sum = ws.reduce((a, b) => a + b * 0.92, 0);
    let x = (W - sum) / 2;
    subjects.forEach((it, k) => {
      const scale = hs[k]! / it.h;
      move(it, x + ws[k]! / 2 + it.ax * scale, front, scale, 4);
      x += ws[k]! * 0.92;
    });
  }

  // Props: small, in the front row's gaps, alternating sides.
  const props = items.filter((i) => i.role === "prop");
  props.forEach((it, k) => {
    const h = H * 0.12;
    const scale = h / it.h;
    const side = k % 2 === 0 ? 1 : -1;
    const slot = Math.floor(k / 2);
    const x = side > 0 ? W - W * (0.09 + slot * 0.13) : W * (0.09 + slot * 0.13);
    // Behind the subjects' layer, so a prop never covers a person or pet.
    move(it, x + it.ax * scale, H * 0.985, scale, 3);
  });

  // Sky: keep within the top third, kept small enough not to crowd.
  for (const it of items.filter((i) => i.role === "sky")) {
    const maxY = H * 0.34;
    const y = Math.min(it.piece.y, maxY);
    const h = it.h * it.piece.scale;
    const scale = h > H * 0.3 ? (H * 0.3) / it.h : it.piece.scale;
    if (y !== it.piece.y || scale !== it.piece.scale) move(it, it.piece.x, y, scale);
  }

  // Ground the model cut spans the width, at the bottom of its layer's band, behind what's on that layer.
  for (const it of items.filter((i) => i.role === "ground")) {
    const scale = (W * 1.05) / it.w;
    const y = it.piece.layer <= 1 ? horizon + H * 0.08 : it.piece.layer === 2 ? horizon + H * 0.2 : H + H * 0.02;
    move(it, W / 2 + it.ax * scale, y, scale);
    if (!it.piece.locked) ops.push({ op: "reorder", id: it.piece.id, to: "back" });
  }
  // No ground at all? Add hills and a bank so nothing stands on sky: snowy
  // only on a winter card, green otherwise.
  const hasGround = items.some((i) => i.role === "ground" || (i.role === "backdrop" && /hills|snow-bank|ground/.test(i.asset.id)));
  if (!hasGround) {
    // By name only: library pieces carry tags like "christmas" whatever the card.
    const wintry = items.some((i) => /\b(snow\w*|winter|christmas|xmas|santa|elf|elves|reindeer|sleigh|ski\w*|igloo|penguin|icicles?|frost\w*|mittens?)\b/i.test(i.asset.name));
    const green = { "hills-far": [{ from: "sky", to: "mint" }], "hills-near": [{ from: "snow", to: "moss" }], "snow-bank": [{ from: "snow", to: "pine" }] } as const;
    for (const [id, layer] of [["hills-far", 1], ["hills-near", 2], ["snow-bank", 4]] as const) {
      const a = assetOf(id);
      if (!a) continue;
      const recolour = wintry ? [] : green[id].map((r) => ({ ...r }));
      const piece: Piece = { id: `ground-${id}-${Math.random().toString(36).slice(2, 6)}`, assetId: id, layer, x: W / 2, y: H, scale: 1, rot: 0, flipX: false, recolour: recolour as never, locked: false };
      ops.push({ op: "add", piece });
      items.push({ piece, asset: a, role: "backdrop", w: a.viewBox[2], h: a.viewBox[3], ax: 0, top: 0 });
    }
  }
  // Ground: hills behind the setting, a snow bank in front, spanning the width.
  for (const it of items.filter((i) => i.role === "backdrop")) {
    const name = it.asset.id;
    if (/stars|sheet/.test(name)) continue;
    // A backdrop the model cut that isn't ground (a sunset sky, a wall) goes
    // at the back, across the width, from the top down.
    if (!/^(hills-far|hills-near|snow-bank)$/.test(name)) {
      const scale = (W * 1.05) / it.w;
      move(it, W / 2 + it.ax * scale, it.top * scale, scale, 0);
      if (!it.piece.locked) ops.push({ op: "reorder", id: it.piece.id, to: "back" });
      continue;
    }
    // A backdrop is drawn across its whole viewBox (its curves' handles overshoot).
    const scale = (W * 1.05) / it.asset.viewBox[2];
    const y = name === "hills-far" ? horizon + H * 0.08 : name === "hills-near" ? horizon + H * 0.2 : H + H * 0.03;
    move(it, W / 2, y, scale, name === "hills-far" ? 1 : name === "hills-near" ? 2 : 4);
    // Ground goes behind everything else on its layer.
    if (!it.piece.locked) ops.push({ op: "reorder", id: it.piece.id, to: "back" });
  }
  return ops;
}
