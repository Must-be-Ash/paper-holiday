// Writes local/spike/styles.html: the sample card and a few model-cut pieces
// in every style, for choosing the second look.
import { readFileSync } from "node:fs";
import type { SpikeRow } from "../src/app.ts";
import { renderPicture, STYLES } from "../src/paper/render.ts";
import { REVIEW_SCRIPT, REVIEW_STATUS, REVIEW_STYLE, vote } from "./review-kit.ts";
import { sampleCard } from "./spike-sheet.ts";

const rows = (JSON.parse(readFileSync(new URL("../local/spike/cuts-v1.json", import.meta.url), "utf8")) as { spike: SpikeRow[] }).spike;
const pick = ["a folk-art reindeer", "an elf hat", "a menorah", "a beagle", "a Chicago skyline"]
  .map((w) => rows.filter((r) => r.what === w).at(-1)!.asset!);
const NAMES: Record<string, string> = {
  shadowbox: "Shadow-box (approved, the main look)",
  construction: "A · Construction paper (South Park): flat matte paper, hand-cut wobbly edges, fibre",
  mixed: "B · Mixed-media collage: printed papers (newsprint, gingham, halftone), white cut margins, tape",
  gouache: "C · Painted-paper cut-outs (Matisse): gouache brush streaks, soft scissor edges",
};
const html = STYLES.map((style) => `<h2>${NAMES[style]}</h2>${style === "shadowbox" ? "" : vote(`style2:${style}`)}${renderPicture(sampleCard(style))}<div style="display:flex;gap:8px;margin-top:8px">${
  pick.map((asset) => renderPicture({ width: 220, height: 220, background: "cream", style,
    pieces: [{ id: asset.id, asset, x: 110, y: 110 + (asset.anchor[1] - 100), scale: 1, layer: 3 }] })).join("")}</div>`).join("");
await Bun.write(new URL("../local/spike/style-compare.html", import.meta.url),
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Paper Holiday · second style</title>${REVIEW_STYLE}</head><body>${REVIEW_STATUS}
<h1>Pick the second style</h1><p>Same pieces, four renderers. 👍 the direction(s) you like, 👎 the rest, and leave notes: what to push further, what to drop. You can 👍 more than one.</p>
${html}<div class="q"><b>Anything else about the second style?</b> ${vote("style2:general")}</div>${REVIEW_SCRIPT}</body></html>`);
console.log("local/spike/style-compare.html");
