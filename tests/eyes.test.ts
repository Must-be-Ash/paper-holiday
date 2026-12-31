// The agent sees the picture, knows the selection, and can fix a face or a part.
import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { firstStep, testApp } from "@5d-tech/scene-loop/testing";
import jpeg from "jpeg-js";
import { STARTER_BY_ID } from "../library/starter/index.ts";
import { imageSize, lean, turnHead } from "../src/agent/faces.ts";
import { orientation, upright } from "../src/agent/photos.ts";
import { assembleDoll, gearOf, refitHead } from "../src/agent/rig.ts";
import { createApp } from "../src/app.ts";
import { editParts } from "../src/doc/part-edits.ts";
import type { Project } from "../src/doc/types.ts";
import { boxOf } from "../src/paper/render.ts";
import { render } from "../src/paper/raster.ts";

const deer = STARTER_BY_ID.get("reindeer")!;

/** A JPEG `w`×`h`, red in its left half and blue in its right, tagged with an EXIF orientation. */
function tagged(w: number, h: number, o: number) {
  const data = Buffer.alloc(w * h * 4, 255);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set(x < w / 2 ? [255, 0, 0, 255] : [0, 0, 255, 255], (y * w + x) * 4);
  const jpg = jpeg.encode({ data, width: w, height: h }, 95).data;
  const exif = Buffer.from([0xff, 0xe1, 0, 34, ...Buffer.from("Exif\0\0"), 0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, o, 0, 0, 0, 0, 0, 0]);
  return new Uint8Array(Buffer.concat([jpg.subarray(0, 2), exif, jpg.subarray(2)]));
}
const pixel = (b: Uint8Array, fx: number, fy: number) => {
  const i = jpeg.decode(b, { useTArray: true });
  const at = (Math.floor(fy * i.height) * i.width + Math.floor(fx * i.width)) * 4;
  return i.data[at]! > 128 ? "red" : "blue";
};

test("a phone photo is turned upright by its orientation tag, every way round", async () => {
  // Which side the stored left half (red) ends up on.
  const red: Record<number, [number, number]> = { 1: [0.1, 0.5], 2: [0.9, 0.5], 3: [0.9, 0.5], 4: [0.1, 0.5], 5: [0.5, 0.1], 6: [0.5, 0.1], 7: [0.5, 0.9], 8: [0.5, 0.9] };
  for (let o = 1; o <= 8; o++) {
    const raw = tagged(80, 40, o);
    expect(orientation(raw)).toBe(o);
    const { bytes } = await upright(raw, "image/jpeg");
    expect(imageSize(bytes)).toEqual(o > 4 ? { width: 40, height: 80 } : { width: 80, height: 40 });
    if (o > 1) expect(orientation(bytes)).toBe(1);
    const [x, y] = red[o]!;
    expect(pixel(bytes, x, y)).toBe("red");
    expect(pixel(bytes, 1 - x, 1 - y)).toBe("blue");
  }
});

/** A 100×60 head lying on its left side: a red dot (the nose) right of its middle. */
async function lying() {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="60"><rect width="100" height="60" fill="#a86"/><circle cx="70" cy="30" r="8" fill="#f00"/></svg>`;
  const img = await render(svg, { width: 100, transparent: true });
  return { url: `data:image/png;base64,${Buffer.from(img.png).toString("base64")}`, aspect: 100 / 60, eyes: [0.25, 0.5] as [number, number], nose: [0.7, 0.5] as [number, number] };
}

test("turning a head turns its eyes and nose with it, and the headgear follows", async () => {
  const head = await lying();
  const up = await turnHead(head, 90);
  expect(up.aspect).toBeCloseTo(0.6, 1);
  expect(up.eyes[0]).toBeCloseTo(0.5, 1);
  expect(up.eyes[1]).toBeCloseTo(0.25, 1);
  expect(up.nose![1]).toBeCloseTo(0.7, 1);
  expect(lean([10, 10], [20, 10])).toBe(0);
  expect(lean([10, 10], [10, 20])).toBe(90);

  const body = { ...deer, id: "b", parts: deer.parts.filter((p) => !/head|nose|eye|ear/.test(p.name)) };
  const doll = assembleDoll(body, head, { gear: "reindeer", pet: true });
  // One pair of antlers, not the body's as well.
  expect(doll.parts.filter((p) => p.name === "antlers")).toHaveLength(1);
  const fixed = refitHead(doll, up, { gear: gearOf(doll), nose: false });
  expect(fixed.parts.filter((p) => p.name === "antlers")).toHaveLength(1);
  expect(fixed.parts.some((p) => p.name === "red-nose")).toBe(false);
  const was = boxOf(doll.parts.filter((p) => p.name === "head")), now = boxOf(fixed.parts.filter((p) => p.name === "head"));
  expect(now.h).toBeGreaterThan(now.w);
  expect(now.y1).toBeCloseTo(was.y1, 0);
  expect(now.w * now.h).toBeCloseTo(was.w * was.h, -2);
  // The body is untouched.
  expect(fixed.anchor).toEqual(doll.anchor);
  expect(fixed.parts.find((p) => p.name === "body")).toEqual(doll.parts.find((p) => p.name === "body")!);
});

test("part edits are exact: only the named part changes, and bad ones are refused", () => {
  const names = deer.parts.map((p) => p.name);
  const gone = editParts(deer, [{ part: "antlers", remove: true }], "x1");
  expect(gone.parts.map((p) => p.name)).toEqual(names.filter((n) => n !== "antlers"));
  const before = boxOf(deer.parts.filter((p) => p.name === "antlers"));
  const moved = editParts(deer, [{ part: "antlers", move: [10, -5] }, { part: "antlers", resize: 2 }], "x2");
  const after = boxOf(moved.parts.filter((p) => p.name === "antlers"));
  expect(after.w).toBeCloseTo(before.w * 2, 3);
  expect((after.x0 + after.x1) / 2).toBeCloseTo((before.x0 + before.x1) / 2 + 10, 3);
  for (const n of names.filter((x) => x !== "antlers")) expect(moved.parts.find((p) => p.name === n)).toEqual(deer.parts.find((p) => p.name === n)!);
  const drawn = editParts(deer, [{ part: "bow-tie", shapes: [{ d: "M90,90 L110,110 L110,90 L90,110 Z", paper: "gold" }], order: "back" }], "x3");
  expect(drawn.parts[0]!.name).toBe("bow-tie");
  // A group turns and grows as one, about its shared middle.
  const pair = editParts(deer, [{ part: "antlers", with: ["head"], resize: 0.5 }], "x4");
  const g0 = boxOf(deer.parts.filter((p) => /^(antlers|head)$/.test(p.name))), g1 = boxOf(pair.parts.filter((p) => /^(antlers|head)$/.test(p.name)));
  expect(g1.w).toBeCloseTo(g0.w / 2, 3);
  expect(g1.y0 + g1.y1).toBeCloseTo(g0.y0 + g0.y1, 3);
  expect(() => editParts(deer, [{ part: "wings", remove: true }], "x")).toThrow(/there is no part/);
  expect(() => editParts(deer, [{ part: "bow", shapes: [{ d: "javascript:alert(1)", paper: "gold" }] }], "x")).toThrow();
});

type Msg = { role: string; content: unknown };
const pictures = (m: Msg[]) => JSON.stringify(m).split("data:image/").length - 1;

test("with a doll on the card, a screenshot goes to the agent, which sees the card, the selection and the screenshot, and fixes the face", async () => {
  const root = mkdtempSync(join(tmpdir(), "ph-eyes-"));
  mkdirSync(join(root, "uploads"));
  writeFileSync(join(root, "uploads", "me.png"), readFileSync(join(import.meta.dir, "../agent/icon.png")));
  writeFileSync(join(root, "uploads", "Screenshot.png"), readFileSync(join(import.meta.dir, "../agent/icon.png")));
  const attach = (words: string, f: string) => `${words}\n\nThe person attached these files:\n- uploads/${f} (image/png, 1 KB)`;
  const turns: Msg[][] = [];
  let reads = 0;
  let doll = "";
  const t = await testApp(createApp({ filesRoot: root }), {
    models: { complete: (_a, messages) => {
      const s = String(messages[0]?.content ?? "");
      if (s.startsWith("You look at a photo")) {
        reads++;
        return JSON.stringify({ sheets: [{ label: "Dog", kind: "dog", features: ["dressed as a reindeer"], photo: 1, face: [0.5, 0.4, 0.2, 0.25] }] });
      }
      if (s.startsWith("You cut pieces")) return JSON.stringify({ name: "Body", tags: ["doll"], anchor: deer.anchor, parts: deer.parts.filter((p) => p.name !== "head") });
      if (s.startsWith("You are Paper Holiday") && doll) {
        turns.push(structuredClone(messages) as Msg[]);
        return firstStep(messages) ? { calls: [{ name: "face_fix", args: { piece: doll, turn: 90, paperNose: false } }] } : "Fixed.";
      }
      return "OK.";
    } },
  });
  await t.prompt(attach("my dog as a reindeer", "me.png"));
  const find = () => (t.view("project") as Project).pieces.find((p) => p.id.startsWith("doll"));
  const end = Date.now() + 15000;
  while (!find() || (t.view("cast") as { status: string }).status !== "done" || !t.said().includes("OK.")) { if (Date.now() > end) throw new Error("timed out: " + JSON.stringify([t.view("cast"), t.view("jobs"), t.turns().length]).slice(0, 900)); await Bun.sleep(20); }
  await Bun.sleep(100);
  doll = find()!.id;
  const was = find()!.assetId;

  await t.send("select", { piece: doll, part: null });
  await t.prompt(attach("its head is still tilted", "Screenshot.png"));
  while (!turns.length || find()!.assetId === was) { if (Date.now() > end + 10000) throw new Error("timed out"); await Bun.sleep(20); }
  await Bun.sleep(300);
  // The screenshot wasn't read as new people.
  expect(reads).toBe(1);
  expect((t.view("project") as Project).pieces.filter((p) => p.id.startsWith("doll"))).toHaveLength(1);
  const first = turns[0]!;
  expect(JSON.stringify(first)).toContain(`selected ${doll}`);
  // The card, the selected piece, and the screenshot.
  expect(pictures(first)).toBe(3);
  // After the fix it's shown the card and the piece again.
  expect(pictures(turns[1]!)).toBe(5);
  const fixed = t.family("asset").get(find()!.assetId) as typeof deer;
  expect(fixed.parts.some((p) => p.name === "red-nose")).toBe(false);
  // One undo takes it back.
  await t.send("undo", null);
  expect(find()!.assetId).toBe(was);
}, 40000);

test("every tool's arguments are a schema that model services accept", () => {
  // A list for "items" (how a tuple is written) is refused, and then every turn fails.
  const app = createApp({}) as unknown as { events: Record<string, { args?: unknown }>; def: { turns: { tools: string[] } } };
  const walk = (v: unknown, at: string) => {
    if (!v || typeof v !== "object") return;
    if (Array.isArray((v as { items?: unknown }).items)) throw new Error(`${at} uses a tuple`);
    for (const [k, x] of Object.entries(v)) walk(x, `${at}.${k}`);
  };
  let checked = 0;
  for (const name of app.def.turns.tools) {
    expect(app.events[name]).toBeDefined();
    if (app.events[name]!.args) checked++;
    walk(app.events[name]!.args, name);
  }
  expect(checked).toBeGreaterThan(9);
});

test("a model that can't take pictures still answers, from the words", async () => {
  let refused = 0;
  const t = await testApp(createApp(), { models: { complete: (_a, messages) => {
    if (pictures(messages as never)) { refused++; throw new Error("HTTP 400: no image input"); }
    return "Done from the words.";
  } } });
  await t.prompt("make the sky darker");
  expect(refused).toBe(1);
  expect(t.said()).toContain("Done from the words.");
});
