// The picture as the exports see it: one function both the scene and the
// agent call, so a PNG from the scene and one from the agent are the same.
import { STARTER_BY_ID } from "../../library/starter/index.ts";
import { FORMATS } from "../doc/formats.ts";
import type { Project } from "../doc/types.ts";
import { renderPicture, type RenderOptions } from "../paper/render.ts";
import type { Asset } from "../paper/types.ts";

/** Card trim is 5 in wide over 700 units: 140 units per inch. */
export const UNITS_PER_INCH = 140;
/** Print bleed: ⅛ inch on every side. */
export const BLEED = UNITS_PER_INCH / 8;

export function exportSvg(project: Project, assets: (id: string) => Asset | undefined, options: RenderOptions = {}) {
  const { width, height } = FORMATS[project.format];
  const pieces = project.pieces.flatMap((p) => {
    const asset = assets(p.assetId) ?? STARTER_BY_ID.get(p.assetId);
    return asset ? [{ ...p, asset }] : [];
  });
  return renderPicture({ width, height, background: project.background, style: project.style, pieces, snow: Boolean(project.snow) }, { ids: "x", ...options });
}

/** A new name every time: a chat publishes each path once, so a later export
 * with the same name would never reach it. */
export const fileName = (project: Project, ext: string) =>
  `paper-holiday-${project.format}-${new Date().toISOString().slice(0, 19).replace(/[T:]/g, "-")}.${ext}`;
