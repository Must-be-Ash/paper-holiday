import { expect, test } from "bun:test";
import { testApp } from "@5d-tech/scene-loop/testing";
import { createApp } from "../src/app.ts";

const noModel = { models: { complete: () => "unused" } };
const deer = (t: { view(name: string): unknown }) =>
  (t.view("project") as { pieces: { id: string; x: number; flipX: boolean }[] }).pieces.find((p) => p.id === "reindeer")!;

test("edits, undo and redo are code: no model call", async () => {
  const t = await testApp(createApp(), noModel);
  const x0 = deer(t).x;
  expect(await t.send("edit", { ops: [{ op: "transform", id: "reindeer", x: 400 }] })).toEqual({ ok: true });
  await t.send("edit", { ops: [{ op: "transform", id: "reindeer", flipX: true }] });
  expect(deer(t)).toMatchObject({ x: 400, flipX: true });
  await t.send("undo");
  expect(deer(t)).toMatchObject({ x: 400, flipX: false });
  await t.send("undo");
  expect(deer(t).x).toBe(x0);
  expect(t.view("history")).toMatchObject({ canUndo: false, canRedo: true });
  await t.send("redo");
  expect(deer(t).x).toBe(400);
  expect(await t.send("undo")).toEqual({ ok: true });
  expect(await t.send("undo")).toEqual({ ok: false, error: "Nothing to undo." });
  expect(t.completions()).toEqual([]);
});

test("a new edit clears redo; a refused edit changes nothing", async () => {
  const t = await testApp(createApp(), noModel);
  await t.send("edit", { ops: [{ op: "transform", id: "reindeer", x: 400 }] });
  await t.send("undo");
  await t.send("edit", { ops: [{ op: "transform", id: "reindeer", x: 300 }] });
  expect(t.view("history")).toMatchObject({ canRedo: false });
  const before = JSON.stringify(t.view("project"));
  const r = await t.send("edit", { ops: [{ op: "transform", id: "reindeer", x: 1 }, { op: "remove", id: "nope" }] });
  expect(r).toEqual({ ok: false, error: 'there is no piece "nope"' });
  expect(JSON.stringify(t.view("project"))).toBe(before);
});

test("versions: save, go back (undoable), branch, delete", async () => {
  const t = await testApp(createApp(), noModel);
  const saved = (await t.send("version.save", {})) as { id: string; name: string };
  expect(saved.name).toBe("Version 1");
  await t.send("edit", { ops: [{ op: "transform", id: "reindeer", x: 400 }] });
  await t.send("version.save", { name: "Moved" });
  expect(await t.send("version.restore", { id: saved.id })).toEqual({ ok: true });
  expect(deer(t).x).not.toBe(400);
  // Branch: edit the old version; both saved versions stay.
  await t.send("edit", { ops: [{ op: "transform", id: "reindeer", flipX: true }] });
  expect(t.family("version").size).toBe(2);
  // Going back was one undoable step.
  await t.send("undo");
  await t.send("undo");
  expect(deer(t).x).toBe(400);
  await t.send("version.delete", { id: saved.id });
  expect(t.family("version").size).toBe(1);
  expect(t.completions()).toEqual([]);
});

test("Phase 3 gate: rearrange, recolour, undo, restyle, reload — no model, nothing lost", async () => {
  const { mkdtempSync } = await import("node:fs");
  const { join } = await import("node:path");
  const { tmpdir } = await import("node:os");
  const stateFile = join(mkdtempSync(join(tmpdir(), "ph-")), "project.json");
  const t = await testApp(createApp({ stateFile }), noModel);
  await t.send("edit", { ops: [{ op: "transform", id: "reindeer", x: 500, y: 900 }] });
  await t.send("edit", { ops: [{ op: "reorder", id: "cottage", to: "back" }, { op: "setLayer", id: "tree-front", layer: 2 }] });
  await t.send("edit", { ops: [{ op: "recolour", id: "cottage", from: "kraft", to: "rose" }] });
  await t.send("edit", { ops: [{ op: "recolour", id: "reindeer", part: "nose", from: "cranberry", to: "gold" }] });
  await t.send("undo");
  await t.send("edit", { ops: [{ op: "setStyle", style: "gouache" }] });
  await t.send("version.save", { name: "Mine" });
  const before = t.view("project");
  expect(t.completions()).toEqual([]);

  const reloaded = await testApp(createApp({ stateFile }), noModel);
  expect(reloaded.view("project")).toEqual(before);
  expect((before as { style: string }).style).toBe("gouache");
  expect(reloaded.family("version").size).toBe(1);
  expect(reloaded.view("history")).toMatchObject({ canUndo: true });
  expect(reloaded.completions()).toEqual([]);
});

test("every template loads with only library pieces, as one undoable change", async () => {
  const { TEMPLATES } = await import("../src/doc/templates.ts");
  const { STARTER_BY_ID } = await import("../library/starter/index.ts");
  const { applyOps } = await import("../src/doc/ops.ts");
  expect(TEMPLATES.length).toBeGreaterThanOrEqual(6);
  const t = await testApp(createApp(), noModel);
  for (const tpl of TEMPLATES) {
    const p = tpl.build();
    for (const q of p.pieces) expect(STARTER_BY_ID.has(q.assetId)).toBe(true);
    // Every piece is valid: re-adding them all through ops must succeed.
    applyOps({ ...p, pieces: [] }, p.pieces.map((piece) => ({ op: "add" as const, piece })), { hasAsset: (id) => STARTER_BY_ID.has(id) });
    expect(await t.send("template.use", { id: tpl.id })).toEqual({ ok: true });
    expect((t.view("project") as { pieces: unknown[] }).pieces).toHaveLength(p.pieces.length);
  }
  await t.send("undo");
  expect(t.completions()).toEqual([]);
});
