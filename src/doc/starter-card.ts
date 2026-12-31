// The picture a new chat opens on: a night village card, built from the
// starter library with no model call. (Phase 4 adds the templates.)
import type { Piece, Project } from "./types.ts";

const p = (id: string, assetId: string, layer: number, x: number, y: number, scale: number, extra: Partial<Piece> = {}): Piece =>
  ({ id, assetId, layer, x, y, scale, rot: 0, flipX: false, recolour: [], locked: false, ...extra });

/** A fresh canvas: night sky, stars, moon and snowy ground, nothing else. */
export const blankCard = (): Project => ({
  format: "card",
  style: "shadowbox",
  background: "midnight",
  pieces: [
    p("stars", "stars", 0, 350, 230, 1.75),
    p("moon", "moon", 0, 540, 170, 1.3),
    p("hills-far", "hills-far", 1, 350, 640, 2.2),
    p("hills-near", "hills-near", 2, 350, 790, 2.2),
    p("snow-bank", "snow-bank", 4, 350, 1000, 2.2),
  ],
});

export const starterCard = (): Project => ({
  format: "card",
  style: "shadowbox",
  background: "midnight",
  pieces: [
    p("stars", "stars", 0, 350, 230, 1.75),
    p("moon", "moon", 0, 540, 170, 1.3),
    p("hills-far", "hills-far", 1, 350, 640, 2.2),
    p("tree-left", "pine-tree", 1, 120, 600, 1.0, { recolour: [{ part: "boughs", from: "pine", to: "spruce" }] }),
    p("tree-right", "pine-tree", 1, 600, 610, 0.85),
    p("hills-near", "hills-near", 2, 350, 790, 2.2),
    p("cottage", "cottage", 2, 330, 720, 1.25),
    p("tree-front", "pine-tree", 3, 540, 830, 1.35),
    p("snow-bank", "snow-bank", 4, 350, 1000, 2.2),
    p("reindeer", "reindeer", 4, 190, 960, 1.25),
  ],
});
