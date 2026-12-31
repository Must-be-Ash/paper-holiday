// Exports made by the agent (resvg): the fallback when a host can't save
// files from the scene, and the chat-only path. They go to the chat as files.
import { readFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import type { Task } from "@5d-tech/scene-loop";
import fontPath from "../../assets/fonts/LilitaOne-Regular.ttf" with { type: "file" };
import { insideSvg } from "../export/inside.ts";
import { buildPdf, CARD_PAGE, rgbaToRgb } from "../export/pdf.ts";
import { BLEED, exportSvg, fileName } from "../export/picture.ts";
import { render } from "../paper/raster.ts";
import { type AppState, assetIn } from "./state.ts";

const font = () => new Uint8Array(readFileSync(fontPath.startsWith(".") ? new URL(fontPath, import.meta.url) : fontPath));

export type ExportKind = "png" | "pdf";

/** Render and publish; emits export.done with the file reference. */
export async function runExport(task: Task<AppState, unknown>, kind: ExportKind) {
  try {
    await exportJob(task, kind);
  } catch (error) {
    await task.emit("export.done", { kind, name: "", ref: "", error: (error as Error).message.slice(0, 160) });
  }
}

async function exportJob(task: Task<AppState, unknown>, kind: ExportKind) {
  const app = task.state().app;
  const project = app.project;
  task.progress(kind === "pdf" ? "Making the print PDF…" : "Making the picture…");
  let bytes: Uint8Array;
  let mime: string;
  if (kind === "png") {
    const out = await render(exportSvg(project, (id) => assetIn(app, id)), { width: 2100 });
    bytes = out.png;
    mime = "image/png";
  } else {
    const page = async (svg: string) => {
      const img = await render(svg, { width: 1575, fonts: [font()] });
      return { kind: "flate" as const, bytes: new Uint8Array(deflateSync(rgbaToRgb(img.pixels))), width: img.width, height: img.height };
    };
    const front = await page(exportSvg(project, (id) => assetIn(app, id), { bleed: BLEED }));
    const pages = [front];
    if (project.cardInside?.trim()) pages.push(await page(insideSvg(project.cardInside)));
    bytes = buildPdf(pages, CARD_PAGE.width, CARD_PAGE.height);
    mime = "application/pdf";
  }
  const name = fileName(project, kind);
  const ref = await task.file(`exports/${name}`, bytes, mime);
  await task.emit("export.done", { kind, name, ref });
}
