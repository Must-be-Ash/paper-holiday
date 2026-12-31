// Exports made in the scene: PNG and the card PDF from a canvas, and a looping
// MP4 with WebCodecs. Saving goes through the host (scene.saveFile); when the
// host can't save, the caller falls back to the agent's export.
import { ArrayBufferTarget, Muxer } from "mp4-muxer";
import fontUrl from "../../assets/fonts/LilitaOne-Regular.ttf?inline";
import { FORMATS } from "../../src/doc/formats.ts";
import type { Project } from "../../src/doc/types.ts";
import { insideSvg } from "../../src/export/inside.ts";
import { buildPdf, CARD_PAGE } from "../../src/export/pdf.ts";
import { BLEED, exportSvg, fileName } from "../../src/export/picture.ts";
import { LOOP } from "../../src/paper/motion.ts";
import type { Asset } from "../../src/paper/types.ts";

type Assets = (id: string) => Asset | undefined;
type HostScene = { saveFile?: (name: string, bytes: Uint8Array) => Promise<{ name: string }> };

/** Draw an SVG string onto a canvas of the given pixel size. */
async function draw(svg: string, width: number, height: number, canvas = document.createElement("canvas")) {
  canvas.width = width;
  canvas.height = height;
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await img.decode();
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);
  return canvas;
}

const bytesOf = async (canvas: HTMLCanvasElement, type: string, quality?: number) =>
  new Uint8Array(await (await new Promise<Blob>((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error("canvas"))), type, quality))).arrayBuffer());

/** Hand bytes to the host to save. Throws "unsupported" when it can't. */
async function save(name: string, bytes: Uint8Array) {
  const scene = (window as unknown as { scene?: HostScene }).scene;
  if (!scene?.saveFile) throw new Error("unsupported");
  try {
    return await scene.saveFile(name, bytes);
  } catch (error) {
    const code = String((error as Error).message ?? error);
    if (code === "declined") throw new Error("declined");
    throw new Error("unsupported");
  }
}

/** For tests and the fallback: the last export's bytes. */
export const last: { name?: string; bytes?: Uint8Array } = {};

export async function exportPng(project: Project, assets: Assets) {
  const { width, height } = FORMATS[project.format];
  const canvas = await draw(exportSvg(project, assets), width * 3, height * 3);
  const bytes = await bytesOf(canvas, "image/png");
  Object.assign(last, { name: fileName(project, "png"), bytes });
  return save(last.name!, bytes);
}

export async function exportPdf(project: Project, assets: Assets) {
  const w = Math.round(CARD_PAGE.width / 72 * 300), h = Math.round(CARD_PAGE.height / 72 * 300);
  const page = async (svg: string) => ({ kind: "jpeg" as const, bytes: await bytesOf(await draw(svg, w, h), "image/jpeg", 0.92), width: w, height: h });
  const pages = [await page(exportSvg(project, assets, { bleed: BLEED }))];
  if (project.cardInside?.trim()) pages.push(await page(insideSvg(project.cardInside, fontUrl)));
  const bytes = buildPdf(pages, CARD_PAGE.width, CARD_PAGE.height);
  Object.assign(last, { name: fileName(project, "pdf"), bytes });
  return save(last.name!, bytes);
}

/** An 8 s seamless loop at 24 fps, H.264 in MP4. */
export async function exportVideo(project: Project, assets: Assets, progress: (done: number) => void) {
  if (typeof VideoEncoder === "undefined") throw new Error("This browser can't make videos.");
  const { width, height } = FORMATS[project.format];
  // H.264 wants even sizes; about 720 px on the short side.
  const k = 720 / Math.min(width, height);
  const w = Math.round((width * k) / 2) * 2, h = Math.round((height * k) / 2) * 2;
  const fps = 24, frames = LOOP * fps;
  const muxer = new Muxer({ target: new ArrayBufferTarget(), video: { codec: "avc", width: w, height: h, frameRate: fps }, fastStart: "in-memory" });
  let failure: unknown;
  const encoder = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: (e) => (failure = e) });
  const config = { codec: "avc1.640028", width: w, height: h, bitrate: 6_000_000, framerate: fps };
  if (!(await VideoEncoder.isConfigSupported(config)).supported) throw new Error("This browser can't encode H.264.");
  encoder.configure(config);
  const canvas = document.createElement("canvas");
  for (let i = 0; i < frames; i++) {
    if (failure) throw failure;
    await draw(exportSvg(project, assets, { motion: i / fps }), w, h, canvas);
    const frame = new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / fps), duration: Math.round(1e6 / fps) });
    encoder.encode(frame, { keyFrame: i % (fps * 2) === 0 });
    frame.close();
    if (encoder.encodeQueueSize > 8) await new Promise((r) => setTimeout(r, 0));
    progress((i + 1) / frames);
  }
  await encoder.flush();
  muxer.finalize();
  const bytes = new Uint8Array(muxer.target.buffer);
  Object.assign(last, { name: fileName(project, "mp4"), bytes });
  return save(last.name!, bytes);
}

/** A small live preview of the inside page (an <img>, so the font loads). */
export function insidePreview(text: string) {
  const svg = insideSvg(text, fontUrl);
  return `<img alt="Inside the card" src="data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}">`;
}
