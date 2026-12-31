// The agent's eyes: the picture, or a close-up of one piece, as an image.
import { boxOf } from "../paper/render.ts";
import { exportSvg } from "../export/picture.ts";
import { render } from "../paper/raster.ts";
import { type AppState, assetIn } from "./state.ts";

/** Where a piece is on the picture: its box in canvas units. */
export function pieceBox(app: AppState, id: string) {
  const p = app.project.pieces.find((x) => x.id === id);
  const a = p && assetIn(app, p.assetId);
  if (!p || !a) return undefined;
  const b = boxOf(a.parts), r = (p.rot * Math.PI) / 180;
  const pts = [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]].map(([x, y]) => {
    const X = (x! - a.anchor[0]) * p.scale * (p.stretch ?? 1) * (p.flipX ? -1 : 1), Y = (y! - a.anchor[1]) * p.scale;
    return [p.x + X * Math.cos(r) - Y * Math.sin(r), p.y + X * Math.sin(r) + Y * Math.cos(r)] as const;
  });
  const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
  return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
}

/** The picture as a PNG data URL; with a piece, only that piece, close up
 * (nothing in front of it, so what's wrong with it can be seen). */
export async function see(app: AppState, piece?: string): Promise<string> {
  const box = piece ? pieceBox(app, piece) : undefined;
  const project = box ? { ...app.project, snow: false, pieces: app.project.pieces.filter((p) => p.id === piece) } : app.project;
  let svg = exportSvg(project, (id) => assetIn(app, id));
  let width = 720;
  if (box) {
    const pad = Math.max(box.w, box.h) * 0.08;
    const [w, h] = [box.w + 2 * pad, box.h + 2 * pad];
    width = Math.round(w >= h ? 760 : (760 * w) / h);
    svg = svg.replace(/viewBox="[^"]*" width="[^"]*" height="[^"]*"/, `viewBox="${box.x - pad} ${box.y - pad} ${w} ${h}" width="${w}" height="${h}"`);
  }
  const img = await render(svg, { width });
  return `data:image/png;base64,${Buffer.from(img.png).toString("base64")}`;
}
