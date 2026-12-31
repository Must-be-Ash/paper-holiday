// Every change to a picture is one op. applyOp is pure: it returns a new
// project or throws OpError with a message for a person (or the model).
import { isPaper } from "../paper/palette.ts";
import { MOTIONS, type MotionKind } from "../paper/motion.ts";
import { LAYERS, type Recolour, STYLES, type Style } from "../paper/render.ts";
import type { Paper } from "../paper/types.ts";
import { FORMATS, type FormatId, isFormat } from "./formats.ts";
import type { Piece, Project } from "./types.ts";

export type Op =
  | { op: "add"; piece: Piece }
  | { op: "remove"; id: string }
  | { op: "duplicate"; id: string; newId: string }
  | { op: "transform"; id: string; x?: number; y?: number; scale?: number; rot?: number; flipX?: boolean }
  | { op: "reorder"; id: string; to: "front" | "back" | "forward" | "backward" }
  | { op: "setLayer"; id: string; layer: number }
  | { op: "recolour"; id: string; part?: string; from: Paper; to: Paper }
  | { op: "lock"; id: string; locked: boolean }
  | { op: "replaceAsset"; id: string; assetId: string; keepRecolour?: boolean }
  | { op: "setBackground"; paper: Paper }
  | { op: "setStyle"; style: Style }
  | { op: "setFormat"; format: FormatId }
  | { op: "setCardText"; text: string }
  | { op: "setSnow"; on: boolean }
  | { op: "setMotion"; id: string; kind: MotionKind; amount?: number };

export class OpError extends Error {}

export type OpContext = {
  /** Whether an asset id exists (starter or this chat's shelf). */
  hasAsset(id: string): boolean;
  /** The part names of an asset, to check a recolour's part. */
  partsOf?(id: string): string[] | undefined;
  /** Whether an asset is a backdrop (hills, ground, sky) that spans the picture. */
  isBackdrop?(id: string): boolean;
};

export const SCALE = { min: 0.08, max: 6 } as const;
const MAX_PIECES = 80;
const MAX_TEXT = 600;

const fail = (message: string): never => {
  throw new OpError(message);
};

const finite = (n: unknown, what: string) =>
  typeof n === "number" && Number.isFinite(n) ? n : fail(`${what} must be a number`);

/** The piece ids an op changes (empty for whole-picture ops). The pin scope
 * guard uses this: a pin lane may only send ops that touch its own piece. */
export const targetOf = (op: Op): string[] => ("id" in op ? [op.id] : op.op === "add" ? [op.piece.id] : []);

function find(project: Project, id: string) {
  const index = project.pieces.findIndex((p) => p.id === id);
  if (index < 0) fail(`there is no piece "${id}"`);
  return { index, piece: project.pieces[index]! };
}

function checkPlace(project: Project, p: Pick<Piece, "x" | "y" | "scale" | "rot" | "layer">) {
  const { width: w, height: h } = FORMATS[project.format];
  finite(p.x, "x");
  finite(p.y, "y");
  finite(p.rot, "rotation");
  if (p.x < -w * 0.5 || p.x > w * 1.5 || p.y < -h * 0.5 || p.y > h * 1.5) fail("that would put the piece too far off the picture");
  if (finite(p.scale, "scale") < SCALE.min || p.scale > SCALE.max) fail(`scale must be between ${SCALE.min} and ${SCALE.max}`);
  if (!Number.isInteger(p.layer) || p.layer < 0 || p.layer >= LAYERS) fail(`layer must be 0 to ${LAYERS - 1}`);
}

const replace = (project: Project, index: number, piece: Piece): Project => ({
  ...project,
  pieces: project.pieces.map((p, i) => (i === index ? piece : p)),
});

const unlocked = (piece: Piece) => (piece.locked ? fail(`"${piece.id}" is locked; unlock it first`) : piece);

export function applyOp(project: Project, op: Op, ctx: OpContext): Project {
  switch (op.op) {
    case "add": {
      const p = op.piece;
      if (project.pieces.length >= MAX_PIECES) fail(`a picture holds at most ${MAX_PIECES} pieces`);
      if (!p.id || project.pieces.some((q) => q.id === p.id)) fail(`piece id "${p.id}" is taken`);
      if (!ctx.hasAsset(p.assetId)) fail(`there is no asset "${p.assetId}"`);
      checkPlace(project, p);
      return { ...project, pieces: [...project.pieces, { ...p, recolour: [...(p.recolour ?? [])] }] };
    }
    case "remove": {
      const { piece } = find(project, op.id);
      unlocked(piece);
      return { ...project, pieces: project.pieces.filter((p) => p.id !== op.id) };
    }
    case "duplicate": {
      const { index, piece } = find(project, op.id);
      if (project.pieces.length >= MAX_PIECES) fail(`a picture holds at most ${MAX_PIECES} pieces`);
      if (!op.newId || project.pieces.some((q) => q.id === op.newId)) fail(`piece id "${op.newId}" is taken`);
      const { width } = FORMATS[project.format];
      const copy: Piece = { ...piece, id: op.newId, locked: false, x: Math.min(piece.x + width * 0.05, width * 1.4), y: piece.y, recolour: [...piece.recolour] };
      const pieces = [...project.pieces];
      pieces.splice(index + 1, 0, copy);
      return { ...project, pieces };
    }
    case "transform": {
      const { index, piece } = find(project, op.id);
      unlocked(piece);
      const next: Piece = {
        ...piece,
        ...(op.x !== undefined ? { x: op.x } : {}),
        ...(op.y !== undefined ? { y: op.y } : {}),
        ...(op.scale !== undefined ? { scale: op.scale } : {}),
        ...(op.rot !== undefined ? { rot: ((op.rot % 360) + 540) % 360 - 180 } : {}),
        ...(op.flipX !== undefined ? { flipX: Boolean(op.flipX) } : {}),
      };
      checkPlace(project, next);
      return replace(project, index, next);
    }
    case "reorder": {
      const { piece } = find(project, op.id);
      unlocked(piece);
      // Order matters only within the piece's layer.
      const same = project.pieces.filter((p) => p.layer === piece.layer);
      const at = same.indexOf(piece);
      const to = { front: same.length - 1, back: 0, forward: Math.min(same.length - 1, at + 1), backward: Math.max(0, at - 1) }[op.to];
      if (to === undefined) fail(`reorder "to" must be front, back, forward or backward`);
      const reordered = same.filter((p) => p !== piece);
      reordered.splice(to!, 0, piece);
      let k = 0;
      return { ...project, pieces: project.pieces.map((p) => (p.layer === piece.layer ? reordered[k++]! : p)) };
    }
    case "setLayer": {
      const { piece } = find(project, op.id);
      unlocked(piece);
      const next = { ...piece, layer: op.layer };
      checkPlace(project, next);
      // A piece moved to a layer goes on top of that layer.
      return { ...project, pieces: [...project.pieces.filter((p) => p !== piece), next] };
    }
    case "recolour": {
      const { index, piece } = find(project, op.id);
      unlocked(piece);
      if (!isPaper(op.from) || !isPaper(op.to)) fail("that paper isn't in the palette");
      if (op.part !== undefined && ctx.partsOf && !ctx.partsOf(piece.assetId)?.includes(op.part))
        fail(`"${piece.id}" has no part "${op.part}"`);
      const rule: Recolour = op.part === undefined ? { from: op.from, to: op.to } : { part: op.part, from: op.from, to: op.to };
      return replace(project, index, { ...piece, recolour: [...piece.recolour, rule].slice(-40) });
    }
    case "lock": {
      const { index, piece } = find(project, op.id);
      return replace(project, index, { ...piece, locked: Boolean(op.locked) });
    }
    case "replaceAsset": {
      const { index, piece } = find(project, op.id);
      unlocked(piece);
      if (!ctx.hasAsset(op.assetId)) fail(`there is no asset "${op.assetId}"`);
      // A fixed version of the same piece keeps the person's recolours; a
      // different piece starts with its own papers.
      return replace(project, index, { ...piece, assetId: op.assetId, recolour: op.keepRecolour ? piece.recolour : [] });
    }
    case "setBackground":
      if (!isPaper(op.paper)) fail("that paper isn't in the palette");
      return { ...project, background: op.paper };
    case "setStyle":
      if (!(STYLES as readonly string[]).includes(op.style)) fail(`style must be one of ${STYLES.join(", ")}`);
      return { ...project, style: op.style };
    case "setFormat": {
      if (!isFormat(op.format)) fail(`format must be one of ${Object.keys(FORMATS).join(", ")}`);
      // Keep the composition, and make any round trip exact: pieces scale by
      // the height ratio, x stays centred and y is kept from the bottom (the
      // ground stays the ground). Backdrops scale by the width ratio so they
      // still span the picture: they also stretch sideways by kx/ky, keeping
      // their height. Ratios multiply back to 1 over any cycle.
      const a = FORMATS[project.format], b = FORMATS[op.format];
      const ky = b.height / a.height, kx = b.width / a.width;
      const pieces = project.pieces.map((p) => {
        const backdrop = ctx.isBackdrop?.(p.assetId) ?? false;
        const stretch = (p.stretch ?? 1) * (backdrop ? kx / ky : 1);
        const { stretch: _old, ...rest } = p;
        return {
          ...rest,
          x: b.width / 2 + (p.x - a.width / 2) * (backdrop ? kx : ky),
          y: b.height - (a.height - p.y) * ky,
          scale: p.scale * ky,
          ...(Math.abs(stretch - 1) < 1e-9 ? {} : { stretch }),
        };
      });
      return { ...project, format: op.format, pieces };
    }
    case "setSnow":
      return { ...project, snow: Boolean(op.on) };
    case "setMotion": {
      const { index, piece } = find(project, op.id);
      unlocked(piece);
      if (!MOTIONS.includes(op.kind)) fail(`motion must be one of ${MOTIONS.join(", ")}`);
      const amount = op.amount ?? 1;
      if (!(amount >= 0 && amount <= 3)) fail("motion amount must be 0 to 3");
      return replace(project, index, { ...piece, motion: { kind: op.kind, amount } });
    }
    case "setCardText":
      if (typeof op.text !== "string") fail("text must be a string");
      if (op.text.length > MAX_TEXT) fail(`the message is longer than ${MAX_TEXT} characters`);
      return { ...project, cardInside: op.text };
    default:
      return fail(`unknown op "${(op as { op?: unknown }).op}"`);
  }
}

/** Apply several ops as one change: all or none. */
export const applyOps = (project: Project, ops: Op[], ctx: OpContext) => ops.reduce((p, op) => applyOp(p, op, ctx), project);
