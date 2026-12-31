import { expect, test } from "bun:test";
import { type FakeModels, firstStep as first, testApp } from "@5d-tech/scene-loop/testing";
import { STARTER_BY_ID } from "../library/starter/index.ts";
import type { AppState, Pin } from "../src/agent/state.ts";
import { createApp } from "../src/app.ts";
import type { Project } from "../src/doc/types.ts";

const deerAsset = STARTER_BY_ID.get("reindeer")!;
const strip = (a = deerAsset) => ({ name: a.name, tags: a.tags, anchor: a.anchor, parts: a.parts });
const sys = (messages: { role: string; content?: unknown }[]) => String(messages[0]?.content ?? "");
const lastUser = (messages: { role: string; content?: unknown }[]) => String([...messages].reverse().find((m) => m.role === "user")?.content ?? "");

/** The first step of a turn the person asked for (not the agent's look at its own cuts). */
const firstStep = (messages: never[]) => first(messages) && !lastUser(messages).includes("The cuts you asked for");

/** A scripted model that plays every lane. `checks` scripts the checker's answers in order. */
function models(opts: { checks?: boolean[]; turn?: (messages: never[]) => unknown; background?: unknown } = {}): FakeModels {
  const checks = [...(opts.checks ?? [])];
  return {
    complete: (_alias, messages) => {
      const s = sys(messages);
      if (s.startsWith("You check paper-cutout")) {
        const pass = checks.length ? checks.shift()! : true;
        return JSON.stringify({ pass, sees: pass ? "looks right" : "", reason: pass ? "" : "the antlers look the same" });
      }
      if (s.startsWith("You change the background")) return JSON.stringify(opts.background);
      if (s.startsWith("You cut pieces")) {
        const u = lastUser(messages);
        if (u.includes('"shapes": [{')) // a one-part re-cut
          return JSON.stringify({ shapes: [{ d: "M140,50 L150,10 L160,50 Z", paper: "gold" }] });
        if (u.includes('{"parts": {')) // a paired re-cut
          return JSON.stringify({ parts: { "far-antler": [{ d: "M130,50 L140,12 L150,50 Z", paper: "gold" }], antlers: [{ d: "M140,50 L150,10 L160,50 Z", paper: "gold" }] } });
        return JSON.stringify({ ...strip(), name: "Cut Reindeer" });
      }
      return (opts.turn ? opts.turn(messages as never) : "OK.") as never;
    },
  };
}

const view = <T>(t: { view(n: string): unknown }, n: string) => t.view(n) as T;
const piece = (t: { view(n: string): unknown }, id: string) => view<Project>(t, "project").pieces.find((p) => p.id === id);
const pins = (t: { view(n: string): unknown }) => view<Pin[]>(t, "pins");
async function settle(t: Awaited<ReturnType<typeof testApp>>, until: () => boolean, ms = 15000) {
  const end = Date.now() + ms;
  while (!until()) {
    if (Date.now() > end) throw new Error("timed out");
    await Bun.sleep(20);
  }
}

test("compose places library pieces now and cut pieces when they're ready", async () => {
  const t = await testApp(createApp(), {
    models: models({
      turn: (messages) => firstStep(messages)
        ? { calls: [{ name: "compose", args: { clear: true, background: "plum", pieces: [
            { library: "cottage", layer: 2, x: 300, y: 800, height: 260 },
            { library: "nope", layer: 2, x: 300, y: 800, height: 260 },
            { cut: "a beagle chasing a sled", layer: 4, x: 400, y: 950, height: 260 },
          ] } }] }
        : "Here it is.",
    }),
  });
  await t.send("describe", { text: "a cabin and our beagle" });
  await settle(t, () => view<{ status: string }[]>(t, "jobs").some((j) => j.status === "done"));
  const p = view<Project>(t, "project");
  expect(p.background).toBe("plum");
  expect(p.pieces.map((x) => x.assetId)).toContain("cottage");
  const cut = p.pieces.find((x) => x.assetId.startsWith("a-beagle"));
  // The arranger puts a subject in the front row.
  expect(cut).toMatchObject({ layer: 4 });
  expect(t.family("asset").size).toBe(1);
});

test("compose stretches backdrops across the picture", async () => {
  const t = await testApp(createApp(), {
    models: models({
      turn: (messages) => firstStep(messages)
        ? { calls: [{ name: "compose", args: { clear: true, pieces: [{ library: "hills-near", layer: 2, x: 350, y: 850, height: 300 }] } }] }
        : "Done.",
    }),
  });
  await t.send("describe", { text: "hills" });
  const hills = view<Project>(t, "project").pieces.find((p) => p.assetId === "hills-near")!;
  expect(400 * hills.scale).toBeGreaterThanOrEqual(700);
});

test("cut.new with replace swaps the piece in place", async () => {
  const t = await testApp(createApp(), { models: models() });
  const before = piece(t, "reindeer")!;
  await t.send("cut.new", { prompt: "another reindeer, folk art", replace: "reindeer", vary: true });
  await settle(t, () => piece(t, "reindeer")!.assetId !== "reindeer");
  expect(piece(t, "reindeer")).toMatchObject({ x: before.x, y: before.y, scale: before.scale, layer: before.layer });
});

test("pins: a part pin re-cuts the pair, changes only that piece, then accept or undo", async () => {
  const t = await testApp(createApp(), { models: models() });
  await t.send("edit", { ops: [{ op: "recolour", id: "reindeer", part: "nose", from: "cranberry", to: "gold" }] });
  const others = JSON.stringify(view<Project>(t, "project").pieces.filter((p) => p.id !== "reindeer"));
  await t.send("pin.add", { pieceId: "reindeer", part: "antlers", at: [200, 820], note: "fewer points" });
  await t.send("pin.add", { pieceId: null, part: null, at: [300, 100], note: "more stars" });
  await t.send("pins.apply");
  // The background pin's model reply is empty here: it fails, the piece pin succeeds.
  await settle(t, () => pins(t).every((p) => p.status === "ready" || p.status === "failed"));
  const [p1] = pins(t);
  expect(p1!.status).toBe("ready");
  const fixed = t.family("asset").get(p1!.after!) as { parts: { name: string; shapes: { paper: string }[] }[]; derivedFrom: string };
  expect(fixed.derivedFrom).toBe("reindeer");
  // Both antlers were re-cut; nothing else in the asset changed.
  expect(fixed.parts.find((x) => x.name === "antlers")!.shapes[0]!.paper).toBe("gold");
  expect(fixed.parts.find((x) => x.name === "far-antler")!.shapes[0]!.paper).toBe("gold");
  expect(JSON.stringify(fixed.parts.find((x) => x.name === "body"))).toBe(JSON.stringify(deerAsset.parts.find((x) => x.name === "body")));
  // Only the reindeer changed, and it kept the person's recolour.
  expect(JSON.stringify(view<Project>(t, "project").pieces.filter((p) => p.id !== "reindeer"))).toBe(others);
  expect(piece(t, "reindeer")!.recolour).toEqual([{ part: "nose", from: "cranberry", to: "gold" }]);
  // The fix isn't on the shelf.
  expect(await t.send("pin.undo", { id: p1!.id })).toEqual({ ok: true });
  expect(piece(t, "reindeer")!.assetId).toBe("reindeer");
});

test("the checker gets one retry", async () => {
  const t = await testApp(createApp(), { models: models({ checks: [false, true] }) });
  await t.send("pin.add", { pieceId: "reindeer", part: "nose", at: [200, 820], note: "bigger" });
  await t.send("pins.apply");
  await settle(t, () => pins(t)[0]!.status === "ready");
  expect(pins(t)[0]!.checker).toBe("looks right");
  const checkerCalls = t.completions().filter((c) => JSON.stringify(c).includes("You check paper-cutout"));
  expect(checkerCalls.length).toBe(2);
});

test("a background fix that tries to touch a person's piece is refused", async () => {
  const t = await testApp(createApp(), {
    models: models({ background: { ops: [{ op: "setBackground", paper: "plum" }, { op: "remove", id: "reindeer" }], say: "Done." } }),
  });
  await t.send("pin.add", { pieceId: null, part: null, at: [300, 100], note: "darker sky" });
  await t.send("pins.apply");
  await settle(t, () => pins(t)[0]!.status === "failed");
  expect(pins(t)[0]!.error).toContain("Refused");
  expect(piece(t, "reindeer")).toBeDefined();
  expect(view<Project>(t, "project").background).toBe("midnight");
});

test("a background fix in scope is applied", async () => {
  const t = await testApp(createApp(), {
    models: models({ background: { ops: [{ op: "setBackground", paper: "plum" }, { op: "add", piece: { id: "x", assetId: "stars", layer: 0, x: 350, y: 300, scale: 1.2, rot: 0, flipX: false, recolour: [], locked: false } }], say: "More stars." } }),
  });
  await t.send("pin.add", { pieceId: null, part: null, at: [300, 100], note: "more stars, purple sky" });
  await t.send("pins.apply");
  await settle(t, () => pins(t)[0]!.status === "ready");
  const p = view<Project>(t, "project");
  expect(p.background).toBe("plum");
  expect(p.pieces.filter((x) => x.assetId === "stars").length).toBe(2);
});

test("locked pieces can't be pinned", async () => {
  const t = await testApp(createApp(), { models: models() });
  await t.send("lock", { id: "cottage", locked: true });
  const r = await t.send("pin.add", { pieceId: "cottage", part: null, at: [1, 1], note: "x" });
  expect(r).toMatchObject({ ok: false });
  void (null as unknown as AppState);
});

test("exports are made by the agent and said in the chat with no model call", async () => {
  const t = await testApp(createApp(), { models: models() });
  await t.send("edit", { ops: [{ op: "setCardText", text: "Happy holidays from all of us" }] });
  await t.send("export.file", { kind: "pdf" });
  await settle(t, () => t.said().some((s) => s.includes("print-ready")), 30000);
  const line = t.said().find((s) => s.includes("print-ready"))!;
  expect(line).toMatch(/\]\(files:exports\/paper-holiday-card-[\d-]+\.pdf/);
  await t.send("export.file", { kind: "png" });
  await settle(t, () => t.said().some((s) => s.includes("![")), 30000);
  expect(t.completions().filter((c) => !JSON.stringify(c).includes("You check"))).toEqual([]);
}, 60000);

test("arrange: the setting stands on one ground line, subjects front and centre, locked pieces stay, the model can't lock", async () => {
  const t = await testApp(createApp(), { models: models() });
  await t.send("lock", { id: "moon", locked: true });
  const moonX = piece(t, "moon")!.x;
  await t.send("edit", { ops: [{ op: "lock", id: "cottage", locked: true }, { op: "transform", id: "reindeer", x: 30, y: 400 }] });
  expect(piece(t, "cottage")!.locked).toBe(false);
  await t.send("arrange");
  const p = view<Project>(t, "project");
  expect(piece(t, "moon")!.x).toBe(moonX);
  const deer = p.pieces.find((x) => x.id === "reindeer")!;
  expect(deer.layer).toBe(4);
  expect(deer.y).toBeGreaterThan(900);
  const setting = p.pieces.filter((x) => ["cottage", "tree-left", "tree-right", "tree-front"].includes(x.id));
  for (const s of setting) expect(s.y).toBeGreaterThan(600);
  expect(t.completions()).toEqual([]);
});

test("a cut whose model call throws ends as failed instead of hanging", async () => {
  const t = await testApp(createApp(), {
    models: { complete: (_a, messages) => {
      if (sys(messages as never).startsWith("You cut pieces")) throw new Error("the model did not answer within 120 seconds");
      return "OK.";
    } },
  });
  await t.send("cut.new", { prompt: "a penguin" });
  await settle(t, () => view<{ status: string }[]>(t, "jobs").some((j) => j.status === "failed"));
  expect(view<{ error: string }[]>(t, "jobs")[0]!.error).toContain("didn't answer");
});

test("compose: a cut with more positions lands as several copies of one piece", async () => {
  const t = await testApp(createApp(), {
    models: models({
      turn: (messages) => firstStep(messages)
        ? { calls: [{ name: "compose", args: { clear: true, pieces: [{ cut: "a brownstone house", layer: 2, x: 150, y: 800, height: 300, more: [{ x: 350, y: 800 }, { x: 550, y: 800, flipX: true }] }] } }] }
        : "Done.",
    }),
  });
  await t.send("describe", { text: "our street" });
  const cuts = () => view<Project>(t, "project").pieces.filter((p) => !p.id.startsWith("ground-"));
  await settle(t, () => cuts().length === 3);
  const ps = cuts();
  expect(new Set(ps.map((p) => p.assetId)).size).toBe(1);
  expect(new Set(ps.map((p) => Math.round(p.x))).size).toBe(3);
  expect(t.completions().filter((c) => JSON.stringify(c).includes("Cut this piece")).length).toBe(1);
});
