import { describe, expect, test } from "bun:test";
import { STARTER_BY_ID } from "../library/starter/index.ts";
import { applyOp, applyOps, type Op, OpError, targetOf } from "../src/doc/ops.ts";
import type { Piece, Project } from "../src/doc/types.ts";

const ctx = {
  hasAsset: (id: string) => STARTER_BY_ID.has(id),
  partsOf: (id: string) => STARTER_BY_ID.get(id)?.parts.map((p) => p.name),
};
const piece = (id: string, assetId: string, layer: number, extra: Partial<Piece> = {}): Piece =>
  ({ id, assetId, layer, x: 350, y: 500, scale: 1, rot: 0, flipX: false, recolour: [], locked: false, ...extra });
const base = (): Project => ({
  format: "card", style: "shadowbox", background: "midnight",
  pieces: [piece("tree", "pine-tree", 2), piece("house", "cottage", 2), piece("deer", "reindeer", 4)],
});
const ids = (p: Project) => p.pieces.map((q) => q.id);
const throws = (fn: () => unknown, text: string) => {
  expect(fn).toThrow(OpError);
  expect(fn).toThrow(text);
};

describe("ops", () => {
  test("never mutate the project they are given", () => {
    const p = base();
    const before = JSON.stringify(p);
    applyOps(p, [
      { op: "transform", id: "deer", x: 10, scale: 2 }, { op: "recolour", id: "deer", from: "cocoa", to: "snow" },
      { op: "reorder", id: "tree", to: "front" }, { op: "remove", id: "house" }, { op: "setFormat", format: "wide" },
    ], ctx);
    expect(JSON.stringify(p)).toBe(before);
  });

  test("add checks ids, assets and placement", () => {
    const p = applyOp(base(), { op: "add", piece: piece("moon", "moon", 0, { x: 600, y: 100 }) }, ctx);
    expect(ids(p)).toContain("moon");
    throws(() => applyOp(p, { op: "add", piece: piece("moon", "moon", 0) }, ctx), "taken");
    throws(() => applyOp(p, { op: "add", piece: piece("x", "nope", 0) }, ctx), "no asset");
    throws(() => applyOp(p, { op: "add", piece: piece("x", "moon", 7) }, ctx), "layer");
    throws(() => applyOp(p, { op: "add", piece: piece("x", "moon", 0, { x: 5000 }) }, ctx), "off the picture");
  });

  test("transform normalises rotation and keeps scale in range", () => {
    const p = applyOp(base(), { op: "transform", id: "deer", rot: 270, flipX: true }, ctx);
    expect(p.pieces[2]).toMatchObject({ rot: -90, flipX: true });
    throws(() => applyOp(base(), { op: "transform", id: "deer", scale: 50 }, ctx), "scale");
    throws(() => applyOp(base(), { op: "transform", id: "deer", x: Number.NaN }, ctx), "number");
  });

  test("a locked piece refuses every change but unlock", () => {
    const p = applyOp(base(), { op: "lock", id: "deer", locked: true }, ctx);
    const blocked: Op[] = [
      { op: "remove", id: "deer" }, { op: "transform", id: "deer", x: 1 }, { op: "reorder", id: "deer", to: "back" },
      { op: "setLayer", id: "deer", layer: 1 }, { op: "recolour", id: "deer", from: "cocoa", to: "snow" },
      { op: "replaceAsset", id: "deer", assetId: "moon" },
    ];
    for (const op of blocked) throws(() => applyOp(p, op, ctx), "locked");
    expect(applyOp(p, { op: "lock", id: "deer", locked: false }, ctx).pieces[2]!.locked).toBe(false);
  });

  test("reorder moves only within the piece's layer", () => {
    const p = applyOp(base(), { op: "reorder", id: "tree", to: "front" }, ctx);
    expect(ids(p)).toEqual(["house", "tree", "deer"]);
    expect(ids(applyOp(p, { op: "reorder", id: "tree", to: "backward" }, ctx))).toEqual(["tree", "house", "deer"]);
    expect(ids(applyOp(base(), { op: "reorder", id: "deer", to: "back" }, ctx))).toEqual(["tree", "house", "deer"]);
  });

  test("setLayer puts the piece on top of its new layer", () => {
    const p = applyOp(base(), { op: "setLayer", id: "tree", layer: 4 }, ctx);
    expect(p.pieces.at(-1)).toMatchObject({ id: "tree", layer: 4 });
  });

  test("recolour checks papers and parts, and keeps rules in order", () => {
    let p = applyOp(base(), { op: "recolour", id: "deer", part: "nose", from: "cranberry", to: "gold" }, ctx);
    p = applyOp(p, { op: "recolour", id: "deer", from: "cocoa", to: "charcoal" }, ctx);
    expect(p.pieces[2]!.recolour).toEqual([{ part: "nose", from: "cranberry", to: "gold" }, { from: "cocoa", to: "charcoal" }]);
    throws(() => applyOp(base(), { op: "recolour", id: "deer", part: "wings", from: "cocoa", to: "gold" }, ctx), "no part");
    throws(() => applyOp(base(), { op: "recolour", id: "deer", from: "cocoa", to: "neon" }, ctx), "palette");
  });

  test("duplicate inserts an unlocked copy right after the original", () => {
    const locked = applyOp(base(), { op: "lock", id: "tree", locked: true }, ctx);
    const p = applyOp(locked, { op: "duplicate", id: "tree", newId: "tree-2" }, ctx);
    expect(ids(p)).toEqual(["tree", "tree-2", "house", "deer"]);
    expect(p.pieces[1]).toMatchObject({ locked: false, assetId: "pine-tree" });
    expect(p.pieces[1]!.x).toBeGreaterThan(p.pieces[0]!.x);
  });

  test("setFormat keeps x centred and y from the bottom", () => {
    const p = applyOp(base(), { op: "setFormat", format: "square" }, ctx);
    const k = 900 / 980;
    expect(p.pieces[0]!.x).toBeCloseTo(450);
    expect(p.pieces[0]!.y).toBeCloseTo(900 - (980 - 500) * k);
    expect(p.pieces[0]!.scale).toBeCloseTo(k);
  });

  test("any cycle of formats comes back exactly", () => {
    const withBackdrop = { ...base(), pieces: [...base().pieces, piece("hills", "hills-near", 2, { scale: 2.2, y: 790 })] };
    const bctx = { ...ctx, isBackdrop: (id: string) => STARTER_BY_ID.get(id)?.tags.includes("backdrop") ?? false };
    const trip = (["wide", "phone", "square", "card"] as const).reduce((p, format) => applyOp(p, { op: "setFormat", format }, bctx), withBackdrop);
    trip.pieces.forEach((p, i) => {
      const q = withBackdrop.pieces[i]!;
      for (const key of ["x", "y", "scale"] as const) expect(p[key]).toBeCloseTo(q[key], 9);
      expect(p.stretch ?? 1).toBeCloseTo(q.stretch ?? 1, 9);
    });
  });

  test("backdrops stretch sideways to span the picture, keeping their height", () => {
    const bctx = { ...ctx, isBackdrop: (id: string) => id === "hills-near" };
    const p0 = { ...base(), pieces: [piece("hills", "hills-near", 2, { scale: 2.2 })] };
    const p = applyOp(p0, { op: "setFormat", format: "wide" }, bctx);
    const [kx, ky] = [1200 / 700, 675 / 980];
    expect(p.pieces[0]!.scale).toBeCloseTo(2.2 * ky);
    expect(p.pieces[0]!.stretch!).toBeCloseTo(kx / ky);
    expect(p.pieces[0]!.scale * p.pieces[0]!.stretch!).toBeCloseTo(2.2 * kx);
  });

  test("whole-picture ops validate their values", () => {
    expect(applyOp(base(), { op: "setStyle", style: "gouache" }, ctx).style).toBe("gouache");
    throws(() => applyOp(base(), { op: "setStyle", style: "neon" as never }, ctx), "style");
    throws(() => applyOp(base(), { op: "setBackground", paper: "neon" }, ctx), "palette");
    throws(() => applyOp(base(), { op: "setCardText", text: "x".repeat(601) }, ctx), "600");
  });

  test("snow and motion", () => {
    const p = applyOps(base(), [{ op: "setSnow", on: true }, { op: "setMotion", id: "deer", kind: "wiggle", amount: 2 }], ctx);
    expect(p.snow).toBe(true);
    expect(p.pieces[2]!.motion).toEqual({ kind: "wiggle", amount: 2 });
    throws(() => applyOp(base(), { op: "setMotion", id: "deer", kind: "spin" as never }, ctx), "motion");
  });

  test("targetOf names the pieces an op touches", () => {
    expect(targetOf({ op: "transform", id: "deer", x: 1 })).toEqual(["deer"]);
    expect(targetOf({ op: "add", piece: piece("p", "moon", 0) })).toEqual(["p"]);
    expect(targetOf({ op: "setStyle", style: "mixed" })).toEqual([]);
  });
});
