// SVG → PNG inside the agent, with resvg compiled to WebAssembly (the guest
// has only bun: no browser, no native binaries). The wasm file is bundled
// beside dist/agent.js by `bun build` (import with type "file").
import { readFileSync } from "node:fs";
import { initWasm, Resvg } from "@resvg/resvg-wasm";
import wasmPath from "@resvg/resvg-wasm/index_bg.wasm" with { type: "file" };

let ready: Promise<void> | undefined;
// Bun emits the bundled path relative to the bundle ("./index_bg-….wasm"), and
// the raw module path in source; resolve relative paths against this module.
const wasmFile = wasmPath.startsWith(".") ? new URL(wasmPath, import.meta.url) : wasmPath;
const init = () => (ready ??= initWasm(readFileSync(wasmFile)));

/** Rasterise an SVG string to PNG bytes, `width` pixels wide. */
export async function rasterise(svg: string, width: number): Promise<Uint8Array> {
  await init();
  const r = new Resvg(svg, { fitTo: { mode: "width", value: width }, background: "#ffffff" });
  return r.render().asPng();
}

/** Rasterise with options; returns the PNG and the raw RGBA pixels. */
export async function render(svg: string, options: { width: number; fonts?: Uint8Array[]; transparent?: boolean }) {
  await init();
  const r = new Resvg(svg, {
    fitTo: { mode: "width", value: options.width },
    ...(options.transparent ? {} : { background: "#ffffff" }),
    ...(options.fonts ? { font: { fontBuffers: options.fonts, loadSystemFonts: false, defaultFontFamily: "Lilita One" } } : {}),
  });
  const img = r.render();
  return { png: img.asPng(), pixels: img.pixels, width: img.width, height: img.height };
}
