// Writes local/spike/templates.html: every template rendered at card size.
import { STARTER_BY_ID } from "../library/starter/index.ts";
import { FORMATS } from "../src/doc/formats.ts";
import { TEMPLATES } from "../src/doc/templates.ts";
import { renderPicture } from "../src/paper/render.ts";

const html = TEMPLATES.map((t, i) => {
  const p = t.build();
  const { width, height } = FORMATS[p.format];
  const missing = p.pieces.filter((q) => !STARTER_BY_ID.has(q.assetId)).map((q) => q.assetId);
  const svg = renderPicture({ width, height, background: p.background, style: p.style,
    pieces: p.pieces.flatMap((q) => { const asset = STARTER_BY_ID.get(q.assetId); return asset ? [{ ...q, asset }] : []; }) }, { ids: `t${i}` })
    .replace(`width="${width}" height="${height}"`, `width="300" height="${Math.round((300 * height) / width)}"`);
  return `<figure style="margin:0;font:12px system-ui">${svg}<figcaption>${t.name}${missing.length ? ` MISSING ${missing}` : ""}</figcaption></figure>`;
}).join("");
await Bun.write("local/spike/templates.html", `<!doctype html><html lang="en"><body style="margin:10px;background:#e9e4da;display:flex;flex-wrap:wrap;gap:10px">${html}</body></html>`);
console.log("local/spike/templates.html");
