// Renders each scenario's final picture from an eval results file, with its
// numbers, to local/eval/sheet.html.  bun tools/eval-sheet.ts [results.json]
import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import { STARTER_BY_ID } from "../library/starter/index.ts";
import type { Project } from "../src/doc/types.ts";
import { exportSvg } from "../src/export/picture.ts";
import type { Asset } from "../src/paper/types.ts";

const file = process.argv[2] ?? `evals/results/${readdirSync("evals/results").sort().at(-1)}`;
type Row = { id: string; who: string; asked: string; error?: string; project?: Project; assets?: Record<string, Asset>; judge?: Record<string, unknown>;
  firstPictureSeconds?: number; totalSeconds?: number; jobs?: number; failedJobs?: string[]; pins?: { note: string; status?: string; error?: string }[]; outOfScope?: string[]; pinSeconds?: number };
const rows = JSON.parse(readFileSync(file, "utf8")) as Row[];
const html = rows.map((r, i) => {
  const svg = r.project ? exportSvg(r.project, (id) => r.assets?.[id] ?? STARTER_BY_ID.get(id), { ids: `e${i}`, grain: false })
    .replace(/ width="(\d+(?:\.\d+)?)" height="(\d+(?:\.\d+)?)"/, (_m, w, h) => ` width="${Math.round((300 * Number(w)) / Number(h))}" height="300"`) : "<p>no picture</p>";
  const j = r.judge ?? {};
  const pins = (r.pins ?? []).map((p) => `${p.status ?? "?"}: ${p.note}${p.error ? ` (${p.error})` : ""}`).join("<br>");
  return `<section style="display:flex;gap:12px;background:#fff;border-radius:10px;padding:10px;margin:8px 0">${svg}<div style="font:12px/1.4 system-ui;max-width:520px">
    <b>${r.id}</b> — ${r.who}<br><i>${r.asked}</i><br>
    ${r.error ? `<b style="color:#b3262f">${r.error}</b><br>` : ""}
    judge: look ${j.look} · clarity ${j.clarity} · match ${j.match}<br><small>${j.worst ?? ""}</small><br>
    first picture ${r.firstPictureSeconds?.toFixed?.(0)} s · total ${r.totalSeconds?.toFixed?.(0)} s · cuts ${r.jobs} ${r.failedJobs?.length ? `(failed: ${r.failedJobs.join("; ")})` : ""}<br>
    ${pins ? `pins (${r.pinSeconds?.toFixed?.(0)} s): <br>${pins}<br>out of scope: ${JSON.stringify(r.outOfScope ?? [])}` : ""}</div></section>`;
}).join("");
mkdirSync("local/eval", { recursive: true });
await Bun.write("local/eval/sheet.html", `<!doctype html><html lang="en"><body style="margin:10px;background:#e9e4da">${html}</body></html>`);
console.log("local/eval/sheet.html");
