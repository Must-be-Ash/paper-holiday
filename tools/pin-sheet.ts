// Before/after of every piece pin in a state file: local/spike/pins.html.
import { readFileSync } from "node:fs";
import { STARTER_BY_ID } from "../library/starter/index.ts";
import type { AppState } from "../src/agent/state.ts";
import { renderPicture } from "../src/paper/render.ts";
import type { Asset } from "../src/paper/types.ts";

const s = JSON.parse(readFileSync(process.argv[2]!, "utf8")) as AppState;
const asset = (id: string) => s.assets[id] ?? STARTER_BY_ID.get(id);
const pic = (a: Asset, tag: string) => renderPicture({ width: 240, height: 240, background: "cream", style: "shadowbox",
  pieces: [{ id: a.id, asset: a, x: 120, y: 120 + (a.anchor[1] - a.viewBox[3] / 2) * 1.1, scale: 1.1, layer: 3 }] }, { grain: false, ids: tag });
const rows = s.pins.filter((p) => p.before && p.after).map((p, i) => `<div style="display:flex;gap:8px;align-items:center;font:13px system-ui;margin:8px 0">
  <div style="width:200px"><b>${p.n}. ${p.part ?? "whole piece"}</b><br>“${p.note}”<br><i>${p.status}</i><br><small>${p.checker ?? ""}</small></div>
  ${pic(asset(p.before!)!, `b${i}`)}${pic(asset(p.after!)!, `a${i}`)}</div>`).join("");
await Bun.write("local/spike/pins.html", `<!doctype html><html lang="en"><body style="margin:12px;background:#e9e4da">${rows}</body></html>`);
console.log("local/spike/pins.html");
