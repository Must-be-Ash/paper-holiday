// Writes local/spike/pick.html: each library item's cuts in a row (shadow-box),
// numbered, for choosing the keeper.
import { readFileSync } from "node:fs";
import type { SpikeRow } from "../src/app.ts";
import { renderPicture } from "../src/paper/render.ts";

const file = process.argv[2] ?? "local/spike/library-v1.json";
const rows = (JSON.parse(readFileSync(file, "utf8")) as { spike: SpikeRow[] }).spike.filter((r) => r.ok && r.asset);
const groups = Map.groupBy(rows, (r) => r.what.replace(/^library:/, ""));
const cell = (r: SpikeRow, i: number) => `<figure style="margin:0;text-align:center;font:11px system-ui">${renderPicture({
  width: 200, height: 200, background: "cream", style: "shadowbox",
  pieces: [{ id: `${r.asset!.id}-${i}`, asset: r.asset!, x: 100, y: 100 + (r.asset!.anchor[1] - 100) * 0.9, scale: 0.9, layer: 3 }],
}, { grain: false })}<figcaption>#${i + 1}</figcaption></figure>`;
const html = [...groups].map(([id, rs]) => `<div style="display:inline-flex;gap:4px;align-items:center;margin:4px;padding:4px;background:#fff;border-radius:8px"><b style="writing-mode:vertical-rl;font:12px system-ui">${id}</b>${rs.map(cell).join("")}</div>`).join("");
await Bun.write("local/spike/pick.html", `<!doctype html><html lang="en"><body style="margin:8px;background:#e9e4da">${html}</body></html>`);
console.log("local/spike/pick.html", groups.size, "items");
