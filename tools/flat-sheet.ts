// Writes local/spike/flat.html: every starter asset drawn with flat fills and
// part outlines, to check the hand-authored geometry before any paper effects.
import { PAPER_COLOURS, isPaper } from "../src/paper/palette.ts";
import { STARTER } from "../library/starter/index.ts";

const cell = STARTER.map((a) => {
  const shapes = a.parts.flatMap((p) => p.shapes.map((s) =>
    `<path d="${s.d}" fill="${isPaper(s.paper) ? PAPER_COLOURS[s.paper] : "#f0f"}" fill-rule="evenodd"><title>${p.name}</title></path>`)).join("");
  return `<figure><svg viewBox="${a.viewBox.join(" ")}" width="320" height="320">${shapes}</svg><figcaption>${a.name}: ${a.parts.map((p) => p.name).join(", ")}</figcaption></figure>`;
}).join("");
await Bun.write(new URL("../local/spike/flat.html", import.meta.url),
  `<!doctype html><html lang="en"><body style="background:#e9e4da;font:14px system-ui;display:flex;gap:16px;flex-wrap:wrap">${cell}</body></html>`);
console.log("local/spike/flat.html");
