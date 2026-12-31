// Ready-made pictures to start from, built only from the starter library.
// No model call: a template is data.
import { starterCard } from "./starter-card.ts";
import type { Piece, Project } from "./types.ts";

let n = 0;
const p = (assetId: string, layer: number, x: number, y: number, scale: number, extra: Partial<Piece> = {}): Piece =>
  ({ id: `${assetId}-${++n}`, assetId, layer, x, y, scale, rot: 0, flipX: false, recolour: [], locked: false, ...extra });

export type Template = { id: string; name: string; blurb: string; build(): Project };

export const TEMPLATES: Template[] = [
  { id: "cabin-night", name: "Cabin night", blurb: "A cottage, pines and a reindeer under the moon.", build: starterCard },
  {
    id: "snowy-village", name: "Snowy village", blurb: "Daytime houses, a snowman and a cardinal.",
    build: () => ({
      format: "card", style: "shadowbox", background: "sky",
      pieces: [
        p("hills-far", 1, 350, 560, 2.2, { recolour: [{ from: "sky", to: "mint" }] }),
        p("forest", 1, 560, 520, 1.1),
        p("hills-near", 2, 350, 760, 2.2),
        p("cottage", 2, 200, 690, 1.15),
        p("cottage", 2, 470, 700, 0.95, { flipX: true, recolour: [{ part: "walls", from: "kraft", to: "blush" }, { from: "berry", to: "spruce" }] }),
        p("pine-tree", 3, 620, 830, 1.2),
        p("snowman", 3, 370, 880, 1.3),
        p("cardinal", 4, 110, 960, 0.8),
        p("snow-bank", 4, 350, 1000, 2.2),
        p("snowflake", 0, 150, 160, 0.45),
        p("snowflake", 0, 560, 130, 0.35, { rot: 20 }),
      ],
    }),
  },
  {
    id: "hanukkah-window", name: "Hanukkah window", blurb: "A menorah on the sill, the city at night outside.",
    build: () => ({
      format: "card", style: "shadowbox", background: "kraft",
      pieces: [
        p("sheet", 0, 350, 790, 2.9),
        p("stars", 0, 350, 360, 1.2),
        p("moon", 0, 470, 320, 0.8),
        p("city-skyline", 1, 350, 760, 2.6, { recolour: [{ from: "midnight", to: "denim" }] }),
        p("window-frame", 3, 350, 880, 3.5),
        p("menorah", 4, 350, 795, 1.25),
        p("dreidel", 4, 165, 800, 0.55),
        p("gelt", 4, 545, 800, 0.5),
      ],
    }),
  },
  {
    id: "new-year-skyline", name: "New Year skyline", blurb: "Fireworks over the city, with a toast.",
    build: () => ({
      format: "card", style: "shadowbox", background: "midnight",
      pieces: [
        p("stars", 0, 350, 300, 1.8),
        p("fireworks", 0, 190, 300, 1.4),
        p("fireworks", 0, 540, 230, 1.0, { recolour: [{ from: "rose", to: "mint" }, { from: "gold", to: "sky" }] }),
        p("city-skyline", 2, 350, 990, 2.5),
        p("numerals-2027", 3, 350, 470, 1.5),
        p("confetti", 4, 350, 140, 1.6),
        p("champagne", 4, 585, 985, 0.75),
      ],
    }),
  },
  {
    id: "family-frame", name: "Family frame", blurb: "A wreath to put your family in.",
    build: () => ({
      format: "card", style: "shadowbox", background: "berry",
      pieces: [
        p("string-lights", 0, 350, 20, 3.4),
        p("wreath", 2, 350, 215, 2.85),
        p("gift", 4, 140, 950, 1.05),
        p("gift", 4, 560, 955, 0.85, { recolour: [{ from: "cranberry", to: "pine" }, { from: "berry", to: "spruce" }] }),
        p("candy-cane", 4, 350, 960, 0.9),
      ],
    }),
  },
  {
    id: "fox-forest", name: "Fox in the forest", blurb: "A fox in the snowy pines at dusk.",
    build: () => ({
      format: "card", style: "shadowbox", background: "plum",
      pieces: [
        p("moon", 0, 520, 190, 1.6),
        p("stars", 0, 350, 260, 1.75),
        p("hills-far", 1, 350, 640, 2.2, { recolour: [{ from: "sky", to: "denim" }] }),
        p("forest", 1, 200, 600, 1.4),
        p("forest", 2, 560, 700, 1.3, { flipX: true }),
        p("hills-near", 2, 350, 820, 2.2),
        p("pine-tree", 3, 110, 890, 1.4),
        p("fox", 4, 400, 960, 1.45),
        p("snow-bank", 4, 350, 1000, 2.2),
        p("snowflake", 0, 140, 140, 0.3),
      ],
    }),
  },
  {
    id: "santa-flight", name: "Santa's flight", blurb: "The sleigh crossing a big moon.",
    build: () => ({
      format: "card", style: "shadowbox", background: "midnight",
      pieces: [
        p("stars", 0, 350, 200, 1.75),
        p("moon", 0, 360, 380, 4.2, { recolour: [{ from: "cream", to: "mustard" }] }),
        p("sleigh", 3, 230, 470, 1.0),
        p("reindeer", 3, 430, 450, 0.75),
        p("reindeer", 3, 570, 430, 0.75),
        p("hills-near", 1, 350, 860, 2.2),
        p("cottage", 2, 200, 860, 0.8),
        p("forest", 2, 520, 860, 0.9),
        p("snow-bank", 4, 350, 1000, 2.2),
      ],
    }),
  },
];

export const TEMPLATE_BY_ID = new Map(TEMPLATES.map((t) => [t.id, t]));
