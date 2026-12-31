import { expect, test } from "bun:test";
import { STARTER_BY_ID } from "../library/starter/index.ts";
import { defaultMotion, LOOP, motionAt, snowAt } from "../src/paper/motion.ts";
import { renderPicture } from "../src/paper/render.ts";

const deer = STARTER_BY_ID.get("reindeer")!;
const pic = { width: 700, height: 980, background: "midnight", style: "shadowbox" as const, snow: true,
  pieces: [{ id: "d", asset: deer, x: 300, y: 900, scale: 1, layer: 3 }] };

test("defaults: trees sway, animals bob, backdrops stay", () => {
  expect(defaultMotion(STARTER_BY_ID.get("pine-tree")!)).toBe("sway");
  expect(defaultMotion(deer)).toBe("bob");
  expect(defaultMotion(STARTER_BY_ID.get("hills-near")!)).toBe("none");
});

test("motion and snow loop exactly", () => {
  for (const kind of ["bob", "sway", "wiggle"] as const)
    expect(motionAt(kind, 1, [100, 190], 1.3)).toBe(motionAt(kind, 1, [100, 190], 1.3 + LOOP));
  expect(snowAt(700, 980, 0)).toBe(snowAt(700, 980, LOOP));
  expect(renderPicture(pic, { motion: 0.5 })).toBe(renderPicture(pic, { motion: 0.5 + LOOP }));
});

test("a still has no animation; live has; a frame has none but moves", () => {
  expect(renderPicture(pic)).not.toContain("<animate");
  // A still keeps its snow, frozen: a PNG of a snowy card shows the flakes.
  expect(renderPicture(pic)).toContain("data-snow");
  expect(renderPicture({ ...pic, snow: false })).not.toContain("data-snow");
  expect(renderPicture(pic, { motion: "live" })).toContain("<animateTransform");
  expect(renderPicture(pic, { motion: "live" })).toContain("data-snow");
  expect(renderPicture(pic, { motion: 1 })).not.toContain("<animate");
  expect(renderPicture(pic, { motion: 1 })).not.toBe(renderPicture(pic, { motion: 1.5 }));
});

test("bounding boxes understand arcs: an ellipse made of two arcs", async () => {
  const { roughBox } = await import("../src/paper/render.ts");
  const b = roughBox("M67,70 A33,31 0 1,0 133,70 A33,31 0 1,0 67,70 Z");
  expect([b.x0, b.y0, b.x1, b.y1]).toEqual([67, 39, 133, 101]);
  const c = roughBox("M10,10 L50,10 L50,40 Z");
  expect([c.x0, c.y0, c.x1, c.y1]).toEqual([10, 10, 50, 40]);
  const h = roughBox("M0,0 H30 V20 Z");
  expect([h.x1, h.y1]).toEqual([30, 20]);
});
