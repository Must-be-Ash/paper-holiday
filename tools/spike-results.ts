// Renders cut results from a state file into local/spike/results.html,
// grouped by prompt, each piece alone on a card in both styles.
//   bun tools/spike-results.ts <path/to/project.json>
import { readFileSync } from "node:fs";
import type { SpikeRow } from "../src/app.ts";
import { renderPicture, type Style } from "../src/paper/render.ts";

const file = process.argv[2];
if (!file) throw new Error("usage: bun tools/spike-results.ts <project.json>");
const rows = (JSON.parse(readFileSync(file, "utf8")) as { spike: SpikeRow[] }).spike;
const card = (row: SpikeRow, style: Style) =>
  row.asset
    ? renderPicture({ width: 220, height: 220, background: "cream", style,
        pieces: [{ id: row.asset.id, asset: row.asset, x: 110, y: 110 + (row.asset.anchor[1] - 100), scale: 1, layer: 3 }] })
    : `<div style="width:220px;height:220px;background:#fdd;font:11px monospace;overflow:auto">${(row.errors ?? []).join("<br>")}</div>`;
const groups = Map.groupBy(rows, (r) => r.what);
const html = [...groups].map(([what, rs]) => `<h3>${what}</h3><div style="display:flex;gap:8px;flex-wrap:wrap">${
  rs.map((r) => `<figure style="margin:0;width:220px">${card(r, "shadowbox")}<figcaption style="font:11px system-ui">${r.asset?.name ?? "failed"} · ${Math.round(r.ms / 1000)}s · ${r.asset?.parts.map((p) => p.name).join(", ") ?? ""}</figcaption></figure>`).join("")
}</div><div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px">${rs.map((r) => card(r, "mixed")).join("")}</div>`).join("");
await Bun.write(new URL("../local/spike/results.html", import.meta.url),
  `<!doctype html><html lang="en"><body style="margin:12px;background:#e9e4da;font-family:system-ui">${html}</body></html>`);
console.log(`local/spike/results.html: ${rows.length} rows`);
