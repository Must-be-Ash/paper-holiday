// The card's inside page: the message, set in Lilita One on cream paper with
// a small paper star. Same SVG for the scene (font as a data URL) and the
// agent (resvg, font passed as a buffer).
import { STARTER_BY_ID } from "../../library/starter/index.ts";
import { PAPER_COLOURS } from "../paper/palette.ts";
import { renderPicture } from "../paper/render.ts";
import { BLEED } from "./picture.ts";

export const INSIDE_FONT = "Lilita One";

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Wrap text to lines of about `max` characters (Lilita is narrow-ish). */
export function wrap(text: string, max = 24) {
  const out: string[] = [];
  for (const para of text.split(/\n/)) {
    let line = "";
    for (const word of para.split(/\s+/).filter(Boolean)) {
      if ((line + " " + word).trim().length > max && line) {
        out.push(line);
        line = word;
      } else line = (line + " " + word).trim();
    }
    out.push(line);
  }
  return out;
}

/** The inside page, 700×980 plus bleed. `fontUrl` embeds the font (browser). */
export function insideSvg(text: string, fontUrl?: string) {
  const w = 700, h = 980, b = BLEED;
  const lines = wrap(text.trim() || " ");
  const size = lines.length > 8 ? 38 : lines.length > 5 ? 46 : 56;
  const lh = size * 1.2;
  const top = h / 2 - ((lines.length - 1) * lh) / 2 + size * 0.35;
  const star = STARTER_BY_ID.get("tree-star");
  const deco = star
    ? renderPicture({ width: 120, height: 120, background: "cream", style: "shadowbox", pieces: [{ id: "s", asset: star, x: 60, y: 60, scale: 0.5, layer: 2 }] }, { grain: false, ids: "in" })
      .replace(/^<svg[^>]*>/, "").replace(/<\/svg>$/, "").replace(/<rect width="120" height="120" fill="[^"]+"\/>/, "")
    : "";
  const face = fontUrl ? `<style>@font-face{font-family:"${INSIDE_FONT}";src:url(${fontUrl})}</style>` : "";
  const texts = lines.map((l, i) => `<text x="${w / 2}" y="${(top + i * lh).toFixed(1)}" text-anchor="middle" font-family="${INSIDE_FONT}" font-size="${size}" fill="${PAPER_COLOURS.berry}">${esc(l)}</text>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-b} ${-b} ${w + 2 * b} ${h + 2 * b}" width="${w + 2 * b}" height="${h + 2 * b}">${face}` +
    `<rect x="${-b}" y="${-b}" width="${w + 2 * b}" height="${h + 2 * b}" fill="${PAPER_COLOURS.cream}"/>` +
    `<g transform="translate(${w / 2 - 60} ${top - size - 150})">${deco}</g>${texts}</svg>`;
}
