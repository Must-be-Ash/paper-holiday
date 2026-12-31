// Renders the icon (agent/icon.png, 512×512) and the listing banner
// (local/brand/banner.png, 1600×900, uploaded by hand on Agency) with the
// paper renderer itself.
import { readFileSync } from "node:fs";
import { STARTER_BY_ID } from "../library/starter/index.ts";
import { renderPicture, type Placed } from "../src/paper/render.ts";
import { render } from "../src/paper/raster.ts";

const font = new Uint8Array(readFileSync(new URL("../assets/fonts/LilitaOne-Regular.ttf", import.meta.url)));
let n = 0;
const p = (id: string, layer: number, x: number, y: number, scale: number, extra: Partial<Placed> = {}): Placed =>
  ({ id: `${id}-${n++}`, asset: STARTER_BY_ID.get(id)!, x, y, scale, layer, ...extra });

// Icon: a bold pine with a gold star, on cranberry, snow at its feet.
const icon = renderPicture({
  width: 512, height: 512, background: "cranberry", style: "shadowbox",
  pieces: [
    p("hills-near", 1, 256, 560, 1.4, { recolour: [{ from: "snow", to: "berry" }] }),
    p("pine-tree", 2, 256, 470, 2.05),
    p("tree-star", 3, 256, 92, 0.62),
    p("snow-bank", 4, 256, 600, 1.4),
  ],
});
await Bun.write("agent/icon.png", (await render(icon, { width: 512 })).png);

// Banner: a wide night scene with the name in Lilita One, cut as paper.
const scene = renderPicture({
  width: 1600, height: 900, background: "midnight", style: "shadowbox",
  pieces: [
    p("stars", 0, 800, 330, 4.2),
    p("moon", 0, 1380, 230, 1.8),
    p("hills-far", 1, 800, 900, 4.2),
    p("forest", 1, 1290, 760, 1.2),
    p("pine-tree", 1, 230, 770, 1.2),
    p("hills-near", 2, 800, 990, 4.2),
    p("cottage", 2, 1100, 860, 1.4),
    p("pine-tree", 3, 1450, 900, 2.0),
    p("snowman", 3, 330, 900, 1.6),
    p("snow-bank", 4, 800, 1000, 4.2),
    p("reindeer", 4, 760, 890, 1.55, { flipX: true }),
  ],
});
const title = `<g font-family="Lilita One" text-anchor="middle">
  <text x="803" y="306" font-size="150" fill="#1c2a4a" opacity=".45">Paper Holiday</text>
  <text x="800" y="300" font-size="150" fill="#f7f4ee" stroke="#e8dcc0" stroke-width="2">Paper Holiday</text>
  <text x="800" y="372" font-size="46" fill="#efe3c8">cut your card with an agent</text></g>`;
const banner = scene.replace(/<\/svg>$/, `${title}</svg>`);
await Bun.write("local/brand/banner.png", (await render(banner, { width: 1920, fonts: [font] })).png);
console.log("agent/icon.png, local/brand/banner.png");
