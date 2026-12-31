// Writes local/spike/styles.html: one sample card in both styles.
import { STARTER_BY_ID } from "../library/starter/index.ts";
import { type Picture, type Placed, renderPicture } from "../src/paper/render.ts";

const a = (id: string) => STARTER_BY_ID.get(id)!;
let n = 0;
const put = (id: string, x: number, y: number, scale: number, layer: number, extra: Partial<Placed> = {}): Placed =>
  ({ id: `${id}-${n++}`, asset: a(id), x, y, scale, layer, ...extra });

export const sampleCard = (style: Picture["style"]): Picture => ({
  width: 700, height: 500, background: "midnight", style,
  pieces: [
    put("stars", 350, 120, 1.75, 0),
    put("moon", 560, 100, 1.1, 0),
    put("hills-far", 350, 400, 1.75, 1),
    put("pine-tree", 120, 330, 0.9, 1, { recolour: [{ part: "boughs", from: "pine", to: "spruce" }] }),
    put("pine-tree", 600, 340, 0.8, 1),
    put("hills-near", 350, 470, 1.75, 2),
    put("cottage", 300, 400, 1.1, 2),
    put("pine-tree", 470, 420, 1.2, 3),
    put("snow-bank", 350, 520, 1.75, 4),
    put("reindeer", 170, 480, 1.0, 4),
  ],
});

const html = `<!doctype html><html lang="en"><body style="margin:0;background:#ddd;display:flex;flex-direction:column;gap:12px;padding:12px">
${renderPicture(sampleCard("shadowbox"))}
${renderPicture(sampleCard("mixed"))}
</body></html>`;
await Bun.write(new URL("../local/spike/styles.html", import.meta.url), html);
console.log("local/spike/styles.html");
