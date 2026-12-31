import { expect, test } from "bun:test";
import { STARTER } from "../library/starter/index.ts";
import { checkAsset, extractJson } from "../src/cutter/validate.ts";

test("every starter piece passes the cutter's own rules", () => {
  for (const a of STARTER.filter((s) => s.viewBox[2] === 200)) {
    const r = checkAsset({ name: a.name, tags: a.tags, anchor: a.anchor, parts: a.parts }, a.id);
    expect(r.ok ? [] : r.errors).toEqual([]);
  }
});

test("rejects relative commands, open paths, unknown papers and bad names", () => {
  const r = checkAsset({ name: "x", parts: [
    { name: "Bad Name", shapes: [{ d: "M0,0 l10,10 L0,10", paper: "neon" }] },
  ] }, "x");
  expect(r.ok).toBe(false);
  const errors = r.ok ? [] : r.errors.join("\n");
  expect(errors).toContain("absolute");
  expect(errors).toContain("closed");
  expect(errors).toContain("palette");
  expect(errors).toContain("lowercase-kebab");
});

test("finds JSON in a fenced reply", () => {
  expect(extractJson('Here:\n```json\n{"a":1}\n```')).toEqual({ a: 1 });
});

test("re-cutting a part changes only that part", async () => {
  const { recutPart } = await import("../src/cutter/part.ts");
  const { reindeer } = await import("../library/starter/reindeer.ts");
  // A sloppy model that also tries to send other parts: only `shapes` is read.
  const complete = async () => ({ text: JSON.stringify({ shapes: [{ d: "M140,50 L150,10 L160,50 Z", paper: "kraft" }], parts: [] }) });
  const r = await recutPart(complete, reindeer, "antlers", "fewer points");
  expect(r.ok).toBe(true);
  if (!r.ok) return;
  for (const p of r.asset.parts)
    expect(p).toEqual(p.name === "antlers" ? r.part : reindeer.parts.find((q) => q.name === p.name)!);
  expect(r.asset.parts.map((p) => p.name)).toEqual(reindeer.parts.map((p) => p.name));
});

test("validator limits: range, part count, duplicates, open subpaths", () => {
  const shape = { d: "M0,0 L10,0 L10,10 Z", paper: "snow" };
  const errs = (raw: unknown) => {
    const r = checkAsset(raw, "x");
    return r.ok ? "" : r.errors.join("\n");
  };
  expect(errs({ name: "x", parts: [{ name: "a", shapes: [{ d: "M0,0 L500,0 L10,10 Z", paper: "snow" }] }] })).toContain("within");
  expect(errs({ name: "x", parts: Array.from({ length: 17 }, (_, i) => ({ name: `p${i}`, shapes: [shape] })) })).toContain("at most 16");
  expect(errs({ name: "x", parts: [{ name: "a", shapes: [shape] }, { name: "a", shapes: [shape] }] })).toContain("twice");
  expect(errs({ name: "x", parts: [{ name: "a", shapes: [{ d: "M0,0 L10,0 L10,10 M20,20 L30,20 L30,30 Z", paper: "snow" }] }] })).toContain("subpath");
  expect(errs({ name: "", parts: [{ name: "a", shapes: [shape] }] })).toContain("name");
});
