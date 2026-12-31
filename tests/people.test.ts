import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type FakeModels, testApp } from "@5d-tech/scene-loop/testing";
import { STARTER_BY_ID } from "../library/starter/index.ts";
import { attachedImages, dollPlaces, parseSheets, photoUrl, wordsWith } from "../src/agent/people.ts";
import type { Cast } from "../src/agent/people.ts";
import { createApp } from "../src/app.ts";
import type { Project } from "../src/doc/types.ts";

const deer = STARTER_BY_ID.get("reindeer")!;
const sys = (m: { content?: unknown }[]) => String(m[0]?.content ?? "");
const models: FakeModels = {
  complete: (_a, messages) => {
    const s = sys(messages);
    if (s.startsWith("You look at a photo"))
      return JSON.stringify({ sheets: [
        { label: "Person 1", kind: "adult", features: ["dark messy hair", "full beard", "septum ring", "black tee"], skin: "skin-3" },
        { label: "Dog", kind: "dog", features: ["golden retriever", "green floral bandana"] },
        { label: "Bad", kind: "dragon", features: "nope", skin: "neon" },
      ] });
    if (s.startsWith("You check paper-cutout")) return JSON.stringify({ pass: true, sees: "ok", reason: "" });
    if (s.startsWith("You cut pieces")) return JSON.stringify({ name: "Doll", tags: ["doll"], anchor: deer.anchor, parts: deer.parts });
    return "OK.";
  },
};
const files = () => {
  const root = mkdtempSync(join(tmpdir(), "ph-files-"));
  mkdirSync(join(root, "uploads"));
  writeFileSync(join(root, "uploads", "family.jpg"), Buffer.from([0xff, 0xd8, 0xff, 0xd9]));
  writeFileSync(join(root, "uploads", "My dog 2.png"), Buffer.from([0x89, 0x50]));
  return root;
};
const cast = (t: { view(n: string): unknown }) => t.view("cast") as Cast | null;
async function settle(until: () => boolean, ms = 15000) {
  const end = Date.now() + ms;
  while (!until()) {
    if (Date.now() > end) throw new Error("timed out");
    await Bun.sleep(20);
  }
}

test("helpers: attachments, sheets, safe paths, placement", () => {
  expect(attachedImages("put us in it\n\nThe person attached these files:\n- uploads/a.jpg (image/jpeg, 12 KB)\n- uploads/n.pdf (application/pdf, 1 KB)")).toEqual(["uploads/a.jpg"]);
  expect(attachedImages("dressed as a reindeer\n\nThe person attached these files:\n- uploads/Screenshot 2026-11-26 at 7.08.23\u202fPM.png (image/png, 2.2 MB)"))
    .toEqual(["uploads/Screenshot 2026-11-26 at 7.08.23\u202fPM.png"]);
  expect(wordsWith("dressed as a reindeer\n\nThe person attached these files:\n- uploads/x.png (image/png, 1 KB)")).toBe("dressed as a reindeer");
  const sheets = parseSheets('{"sheets":[{"kind":"dragon","features":"x","skin":"neon"}]}');
  expect(sheets[0]).toEqual({ label: "Person 1", kind: "adult", features: [], include: true });
  const root = files();
  expect(photoUrl(root, "uploads/family.jpg")).toStartWith("data:image/jpeg;base64,");
  expect(() => photoUrl(root, "../../etc/passwd")).toThrow();
  expect(() => photoUrl(root, "/etc/passwd")).toThrow();
  const places = dollPlaces([{ id: "a", label: "A", kind: "adult", features: [], include: true }, { id: "b", label: "B", kind: "dog", features: [], include: true }], "card");
  expect(places[0]!.layer).toBe(3);
  expect(places[1]!.layer).toBe(4);
  expect(places[0]!.x).toBeLessThan(places[1]!.x);
  // Up to 8 in a row stay inside the card.
  const eight = Array.from({ length: 8 }, (_, i) => ({ id: String(i), label: "x", kind: i % 3 ? "adult" as const : "dog" as const, features: [], include: true }));
  for (const p of dollPlaces(eight, "card")) {
    expect(p.x - (p.scale * 200 * 0.28)).toBeGreaterThan(0);
    expect(p.x + (p.scale * 200 * 0.28)).toBeLessThan(700);
  }
});

test("a photo goes to the reader with no turn, and the dolls are cut straight away", async () => {
  const root = files();
  const t = await testApp(createApp({ filesRoot: root }), { models });
  await t.prompt("put us in it\n\nThe person attached these files:\n- uploads/family.jpg (image/jpeg, 1 KB)");
  await settle(() => cast(t)?.status === "done");
  expect(cast(t)!.sheets.map((s) => s.kind)).toEqual(["adult", "dog", "adult"]);
  const pieces = (t.view("project") as Project).pieces.filter((p) => p.id.startsWith("doll"));
  expect(pieces).toHaveLength(3);
  // The photo never enters the state, and the reader ran with no conversation turn first.
  expect(JSON.stringify(t.view("project"))).not.toContain("base64");
  expect(JSON.stringify(t.view("cast"))).not.toContain("base64");
  // Once the dolls are in, the card is built around them (one turn).
  await settle(() => t.turns().length === 1);
  expect(t.turns()[0]).toContain("make the card around them");
});

test("a photo with spaces in its name and words with it: the reader and the card both get the words", async () => {
  const root = files();
  const seen: string[] = [];
  const t = await testApp(createApp({ filesRoot: root }), {
    models: { complete: (alias, messages, tools) => {
      if (sys(messages).startsWith("You look at a photo")) seen.push(JSON.stringify(messages));
      return models.complete!(alias, messages, tools);
    } },
  });
  await t.prompt("dressed as a reindeer\n\nThe person attached these files:\n- uploads/My dog 2.png (image/png, 1 KB)");
  await settle(() => cast(t)?.status === "done");
  expect(seen[0]).toContain("dressed as a reindeer");
  expect(seen[0]).toContain("data:image/png;base64,");
  await settle(() => t.turns().length === 1);
  expect(t.turns()[0]).toContain("dressed as a reindeer");
});

test("Elf Yourself: the reader finds the face, it's cut from the photo and glued into the doll", async () => {
  const { copyFileSync } = await import("node:fs");
  const root = files();
  copyFileSync(join(import.meta.dir, "../agent/icon.png"), join(root, "uploads", "me.png"));
  const deerParts = deer.parts.map((p) => p.name === "head" ? { ...p, name: "face" } : p);
  const t = await testApp(createApp({ filesRoot: root }), {
    models: { complete: (_a, messages) => {
      const s = sys(messages);
      if (s.startsWith("You look at a photo")) return JSON.stringify({ sheets: [{ label: "Me", kind: "adult", features: ["dressed as an elf", "dark hair"], skin: "skin-3", photo: 1, face: [0.5, 0.4, 0.2, 0.25] }] });
      if (s.startsWith("You cut pieces")) {
        expect(JSON.stringify(messages)).toContain("put your face on it");
        return JSON.stringify({ name: "Elf me", tags: ["doll"], anchor: deer.anchor, parts: deerParts });
      }
      return "OK.";
    } },
  });
  await t.prompt("me as an elf\n\nThe person attached these files:\n- uploads/me.png (image/png, 1 KB)");
  await settle(() => cast(t)?.status === "done", 20000);
  const doll = [...t.family("asset").values()][0] as { photos?: Record<string, string>; parts: { name: string }[] };
  // Assembled: the photo head on the body, with the elf hat over it.
  expect(doll.photos?.head).toStartWith("data:image/jpeg;base64,");
  expect(doll.parts.some((p) => p.name === "hat")).toBe(true);
  // The face never enters the cast view.
  expect(JSON.stringify(t.view("cast"))).not.toContain("base64");

  // A new costume keeps the same photo face: only the body is re-cut.
  const piece = (t.view("project") as Project).pieces.find((p) => p.id.startsWith("doll"))!;
  await t.send("cut.new", { prompt: "Dracula: black suit, red-lined cape", replace: piece.id });
  await settle(() => {
    const now = (t.view("project") as Project).pieces.find((p) => p.id === piece.id)!;
    return now.assetId !== piece.assetId;
  }, 20000);
  const now = (t.view("project") as Project).pieces.find((p) => p.id === piece.id)!;
  const vamp = t.family("asset").get(now.assetId) as { photos?: Record<string, string>; parts: { name: string }[] };
  expect(vamp.photos?.head).toBe(doll.photos!.head!);
  // Dracula wears no elf hat.
  expect(vamp.parts.some((p) => p.name === "hat")).toBe(false);

  // A doll whose face was lost (drawn over) gets the real face back on the next costume.
  await t.send("edit", { ops: [{ op: "replaceAsset", id: piece.id, assetId: "reindeer" }] });
  await t.send("cut.new", { prompt: "a pilgrim: black buckled hat, white collar", replace: piece.id });
  await settle(() => {
    const p = (t.view("project") as Project).pieces.find((x) => x.id === piece.id)!;
    return p.assetId !== "reindeer";
  }, 20000);
  const pil = (t.view("project") as Project).pieces.find((x) => x.id === piece.id)!;
  expect((t.family("asset").get(pil.assetId) as { photos?: Record<string, string> }).photos?.head).toBe(doll.photos!.head!);
}, 30000);

test("the card-around-the-dolls build never overwrites a newer request", async () => {
  const root = files();
  let turnsRun = 0;
  const t = await testApp(createApp({ filesRoot: root }), {
    models: { complete: async (alias, messages, tools) => {
      if (sys(messages).startsWith("You are Paper Holiday")) turnsRun++;
      if (sys(messages).startsWith("You cut pieces")) await Bun.sleep(400);
      return models.complete!(alias, messages, tools);
    } },
  });
  const first = t.prompt("put us in it\n\nThe person attached these files:\n- uploads/family.jpg (image/jpeg, 1 KB)");
  // The person speaks again while the dolls are being cut.
  await settle(() => cast(t)?.status === "cutting");
  await Promise.all([first, t.prompt("actually make it Paris")]);
  await settle(() => cast(t)?.status === "done");
  await Bun.sleep(300);
  const castTurns = t.turns().filter((x) => x.includes("make the card around them"));
  // Scheduled, but skipped without a model call: only "actually make it Paris" reached the model.
  expect(castTurns.length).toBeLessThanOrEqual(1);
  expect(turnsRun).toBe(1);
});

describe("what a photo face goes on", () => {
  test("a thing gets the thing itself, a costume gets a body, and nothing defaults to an elf", async () => {
    const { figurePrompt, dollPrompt } = await import("../src/agent/people.ts");
    const { gearFor } = await import("../src/agent/rig.ts");
    const turkey = figurePrompt("as a roast turkey on a platter, ready for Thanksgiving dinner", false);
    expect(turkey).toContain("THE THING ITSELF");
    expect(turkey).not.toMatch(/\belf|dance/i);
    expect(figurePrompt("dressed as a pilgrim: black buckled hat", false)).toContain("costume BODY");
    const plain = dollPrompt({ id: "s1", label: "You", kind: "adult", features: ["dark hair", "black t-shirt"], face: [0.5, 0.5, 0.2, 0.2], include: true });
    expect(plain).toContain("their own clothes: black t-shirt");
    expect(plain).not.toMatch(/\belf/i);
    expect(gearFor([])).toBe("none");
    expect(gearFor(["as a roast turkey"])).toBe("none");
    expect(gearFor(["dressed as an elf"])).toBe("elf");
  });
});
