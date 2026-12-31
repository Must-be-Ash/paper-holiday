import { expect, test } from "bun:test";
import { STARTER_BY_ID } from "../library/starter/index.ts";
import { arrange } from "../src/doc/layout.ts";
import type { Piece, Project } from "../src/doc/types.ts";
import type { Asset } from "../src/paper/types.ts";

const box = (id: string, name: string): Asset => ({
  id, name, tags: [], viewBox: [0, 0, 200, 200], anchor: [100, 200],
  parts: [{ name: "body", shapes: [{ d: "M20 20 L180 20 L180 200 L20 200 Z", paper: "moss" }] }],
} as unknown as Asset);
const piece = (id: string, assetId: string, layer: number, scale = 1): Piece => ({ id, assetId, layer, x: 300, y: 800, scale, rot: 0, flipX: false, recolour: [], locked: false });
const project = (pieces: Piece[]): Project => ({ format: "card", style: "shadowbox", background: "sky", pieces } as Project);
const run = (assets: Asset[], pieces: Piece[]) => {
  const by = new Map(assets.map((a) => [a.id, a]));
  return arrange(project(pieces), (id) => by.get(id) ?? STARTER_BY_ID.get(id));
};

test("ground the model cut counts as ground: no hills or snow are added", () => {
  const ops = run([box("lawn", "Lawn and Sidewalk"), box("office", "Glass Office Building")], [piece("a", "lawn", 4), piece("b", "office", 1)]);
  expect(ops.some((o) => o.op === "add")).toBe(false);
});

test("a card with no ground gets green hills unless it's a winter card", () => {
  const summer = run([box("grill", "Barbecue Grill")], [piece("a", "grill", 3)]);
  const adds = summer.filter((o) => o.op === "add") as { piece: Piece }[];
  expect(adds.length).toBe(3);
  expect(adds.every((o) => o.piece.recolour.length > 0)).toBe(true);
  const winter = run([box("sled", "Snowy Sleigh")], [piece("a", "sled", 3)]);
  expect((winter.filter((o) => o.op === "add") as { piece: Piece }[]).every((o) => o.piece.recolour.length === 0)).toBe(true);
});

test("a couple is a subject (big, in front) and a banner goes up top", () => {
  const ops = run([box("cp", "Bride and Groom"), box("bn", "Get Well Soon Banner"), box("lawn", "Grass Lawn")], [piece("c", "cp", 3, 0.5), piece("b", "bn", 1, 3), piece("g", "lawn", 4)]);
  const t = (id: string) => ops.find((o) => o.op === "transform" && o.id === id) as { y: number; scale: number } | undefined;
  expect(t("c")!.scale * 200).toBeGreaterThan(1050 * 0.3);
  const banner = t("b");
  expect(!banner || banner.y <= 1050 * 0.34).toBe(true);
});

test("a cut sky backdrop stays at the back; a library gift doesn't make a card wintry", () => {
  const sky = { ...box("sun", "Sunset Sky Backdrop"), tags: ["backdrop"] } as Asset;
  const ops = run([sky, box("cake", "Birthday Cake")], [piece("s", "sun", 4, 3), piece("c", "cake", 3), piece("g", "gift", 3)]);
  const layer = ops.find((o) => o.op === "setLayer" && o.id === "s") as { layer: number } | undefined;
  expect(layer?.layer).toBe(0);
  const adds = ops.filter((o) => o.op === "add") as { piece: Piece }[];
  expect(adds.length).toBe(3);
  expect(adds.every((o) => o.piece.recolour.length > 0)).toBe(true);
});
