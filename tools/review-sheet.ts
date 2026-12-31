// Writes local/spike/review.html: the sample card in both styles, every cut
// from the spike, and the antler re-cuts, for the owner's Phase 2 review.
import { readFileSync } from "node:fs";
import type { SpikeRow } from "../src/app.ts";
import { renderPicture, type Style } from "../src/paper/render.ts";
import { REVIEW_SCRIPT, REVIEW_STATUS, REVIEW_STYLE, vote } from "./review-kit.ts";
import { sampleCard } from "./spike-sheet.ts";

const load = (f: string) => (JSON.parse(readFileSync(new URL(`../local/spike/${f}`, import.meta.url), "utf8")) as { spike: SpikeRow[] }).spike;
const card = (row: SpikeRow, style: Style) => row.asset
  ? renderPicture({ width: 220, height: 220, background: "cream", style,
      pieces: [{ id: row.asset.id, asset: row.asset, x: 110, y: 110 + (row.asset.anchor[1] - 100), scale: 1, layer: 3 }] })
  : "";
// Every reviewable thing gets a vote box: 👍 / 👎 and a note.
const section = (title: string, key: string, rows: SpikeRow[]) => `<h2>${title}</h2>` + [...Map.groupBy(rows, (r) => r.what)].map(([what, rs], g) =>
  `<h3>${what}</h3><div class="row">${rs.map((r, i) => `<figure>${card(r, "shadowbox")}${card(r, "mixed")}<figcaption>${r.asset?.name} · ${Math.round(r.ms / 1000)}s</figcaption>${vote(`${key}:${what}:${i + 1}`)}</figure>`).join("")}</div>` +
  `<div class="group">${vote(`${key}:${what}:all`)}</div>`).join("");

const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Paper Holiday · Phase 2 review</title>
${REVIEW_STYLE}</head><body>
<h1>Paper Holiday · Phase 2 review</h1>
<p>Everything below was drawn by code from vector shapes. Hand-made: the sample card's pieces. Model-cut: every piece in "Cuts" (Sonnet 5.5, one call each, no image model).</p>
${REVIEW_STATUS}
<div class="q"><b>Gate 1.</b> Is the paper look good? ${vote("gate:look")}</div>
<div class="q"><b>Gate 2.</b> Are at least 4 of 5 cut pieces per prompt usable with no hand fixing? ${vote("gate:cuts")}</div>
<h2>The look: the same card in both styles</h2><div class="cards">${renderPicture(sampleCard("shadowbox"))}${vote("look:shadowbox")}<br>${renderPicture(sampleCard("mixed"))}${vote("look:collage")}</div>
${section("Cuts: 5 per prompt (shadow-box, then collage)", "cut", load("cuts-v1.json"))}
${section("Re-cutting one part: the first is the original", "part", load("part-v1.json"))}
<div class="q"><b>Anything else?</b> ${vote("general")}</div>
${REVIEW_SCRIPT}
</body></html>`;
await Bun.write(new URL("../local/spike/review.html", import.meta.url), html);
console.log("local/spike/review.html");
