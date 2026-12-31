// Exact edits to the parts inside one piece: remove, move, turn, resize,
// recolour, redraw or add. Pure: returns a new asset or throws OpError. Moves
// and turns are kept as a matrix on the part, so they work on a photo and on
// drawn shapes alike and lose nothing.
import { checkShapes, LIMITS } from "../cutter/validate.ts";
import { isPaper } from "../paper/palette.ts";
import { boxOf } from "../paper/render.ts";
import type { Asset, Matrix, Part } from "../paper/types.ts";
import { OpError } from "./ops.ts";

export type PartEdit = {
  part: string;
  /** More parts that move, turn and resize with it as one (a whole hat). */
  with?: string[];
  remove?: boolean;
  /** Asset units: right and down. */
  move?: [number, number];
  /** Degrees clockwise, about the part's middle. */
  turn?: number;
  /** 1.2 = a fifth bigger, about the part's middle. */
  resize?: number;
  paper?: string;
  /** New drawing for the part (or a new part). */
  shapes?: { d: string; paper: string }[];
  /** Where it's stacked: "front", "back", or just above/below another part. */
  order?: "front" | "back";
  above?: string;
  below?: string;
};

export const times = (a: Matrix, b: Matrix): Matrix => [
  a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1],
  a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3],
  a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5],
];

const num = (n: unknown, what: string, min: number, max: number) => {
  if (typeof n !== "number" || !Number.isFinite(n) || n < min || n > max) throw new OpError(`${what} must be a number from ${min} to ${max}`);
  return n;
};

export function editParts(asset: Asset, edits: PartEdit[], id: string): Asset {
  let parts = [...asset.parts];
  const names = () => [...new Set(parts.map((p) => p.name))].join(", ");
  for (const e of edits) {
    const mine = parts.filter((p) => p.name === e.part);
    if (!mine.length && !e.shapes) throw new OpError(`there is no part "${e.part}"; the parts are ${names()}`);
    if (e.remove) {
      parts = parts.filter((p) => p.name !== e.part);
      if (!parts.length) throw new OpError("that would remove the whole piece; remove the piece itself instead");
      continue;
    }
    if (e.shapes) {
      if (asset.photos?.[e.part]) throw new OpError("that part is the photo itself: use face_fix for it");
      if (!/^[a-z][a-z0-9-]{0,30}$/.test(e.part)) throw new OpError("a part's name is lowercase-kebab, like left-ear");
      const errors: string[] = [];
      const shapes = checkShapes(e.shapes, `part "${e.part}"`, errors);
      if (errors.length) throw new OpError(errors.slice(0, 4).join("; "));
      if (mine.length) {
        const first = parts.indexOf(mine[0]!);
        parts = parts.flatMap((p, i) => (i === first ? [{ ...p, shapes }] : p.name === e.part ? [] : [p]));
      } else parts.push({ name: e.part, shapes });
    }
    if (e.paper !== undefined) {
      if (!isPaper(e.paper)) throw new OpError(`"${e.paper}" isn't a paper in the palette`);
      parts = parts.map((p) => (p.name === e.part ? { ...p, shapes: p.shapes.map((s) => ({ ...s, paper: e.paper! })) } : p));
    }
    if (e.move || e.turn !== undefined || e.resize !== undefined) {
      const [dx, dy] = e.move ? [num(e.move[0], "move", -300, 300), num(e.move[1], "move", -300, 300)] : [0, 0];
      const a = (num(e.turn ?? 0, "turn", -360, 360) * Math.PI) / 180, k = num(e.resize ?? 1, "resize", 0.1, 10);
      const lost = (e.with ?? []).find((n) => !parts.some((p) => p.name === n));
      if (lost) throw new OpError(`there is no part "${lost}"; the parts are ${names()}`);
      const moving = new Set([e.part, ...(e.with ?? [])]);
      const b = boxOf(parts.filter((p) => moving.has(p.name)));
      const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
      const c = Math.cos(a) * k, s = Math.sin(a) * k;
      const m: Matrix = [c, s, -s, c, cx + dx - c * cx + s * cy, cy + dy - s * cx - c * cy];
      parts = parts.map((p) => (moving.has(p.name) ? { ...p, matrix: times(m, p.matrix ?? [1, 0, 0, 1, 0, 0]) } : p));
    }
    const beside = e.above ?? e.below;
    if (e.order || beside) {
      const moving = parts.filter((p) => p.name === e.part), rest = parts.filter((p) => p.name !== e.part);
      const at = beside ? (e.above ? rest.findLastIndex((p) => p.name === beside) + 1 : rest.findIndex((p) => p.name === beside)) : e.order === "back" ? 0 : rest.length;
      if (beside && !rest.some((p) => p.name === beside)) throw new OpError(`there is no part "${beside}"; the parts are ${names()}`);
      parts = [...rest.slice(0, at), ...moving, ...rest.slice(at)];
    }
  }
  if (parts.length > LIMITS.parts * 3) throw new OpError("that's too many parts for one piece");
  const next: Asset = { ...asset, id, source: "generated", derivedFrom: asset.id, parts };
  if (asset.photos) next.photos = Object.fromEntries(Object.entries(asset.photos).filter(([n]) => parts.some((p: Part) => p.name === n)));
  if (next.photos && !Object.keys(next.photos).length) { delete next.photos; delete next.photoExact; }
  // Keep the frame around everything, but never smaller than it was.
  const b = boxOf(parts), [vx, vy, vw, vh] = asset.viewBox;
  const x0 = Math.min(vx, Math.floor(b.x0 - 4)), y0 = Math.min(vy, Math.floor(b.y0 - 4));
  next.viewBox = [x0, y0, Math.ceil(Math.max(vx + vw, b.x1 + 4) - x0), Math.ceil(Math.max(vy + vh, b.y1 + 4) - y0)];
  return next;
}
