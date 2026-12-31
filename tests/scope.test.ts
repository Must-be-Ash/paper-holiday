import { expect, test } from "bun:test";
import { fresh, outOfScope } from "../src/agent/state.ts";
import type { Op } from "../src/doc/ops.ts";

const app = fresh();
const piece = { pieceId: "reindeer" };
const bg = { pieceId: null };

test("a piece pin may only change its own piece", () => {
  expect(outOfScope(app, piece, [{ op: "replaceAsset", id: "reindeer", assetId: "x" }])).toBeUndefined();
  expect(outOfScope(app, piece, [{ op: "recolour", id: "reindeer", from: "cocoa", to: "snow" }])).toBeUndefined();
  const sneaky: Op[][] = [
    [{ op: "replaceAsset", id: "reindeer", assetId: "x" }, { op: "remove", id: "cottage" }],
    [{ op: "transform", id: "moon", x: 10 }],
    [{ op: "setBackground", paper: "plum" }],
    [{ op: "setStyle", style: "mixed" }],
    [{ op: "remove", id: "reindeer" }],
    [{ op: "add", piece: { id: "x", assetId: "moon", layer: 0, x: 1, y: 1, scale: 1, rot: 0, flipX: false, recolour: [], locked: false } }],
  ];
  for (const ops of sneaky) expect(outOfScope(app, piece, ops)).toBeString();
});

test("a background pin may change the background, add pieces and recolour backdrops only", () => {
  expect(outOfScope(app, bg, [{ op: "setBackground", paper: "plum" }])).toBeUndefined();
  expect(outOfScope(app, bg, [{ op: "recolour", id: "hills-far", from: "sky", to: "mint" }])).toBeUndefined();
  expect(outOfScope(app, bg, [{ op: "recolour", id: "reindeer", from: "cocoa", to: "snow" }])).toBeString();
  expect(outOfScope(app, bg, [{ op: "remove", id: "cottage" }])).toBeString();
  expect(outOfScope(app, bg, [{ op: "transform", id: "reindeer", x: 1 }])).toBeString();
});
