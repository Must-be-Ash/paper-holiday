// The checker lane: rasterise a piece and ask a vision model whether it
// matches what the person asked for. One retry on fail is the caller's job.
import { renderPicture } from "../paper/render.ts";
import { rasterise } from "../paper/raster.ts";
import type { Asset } from "../paper/types.ts";
import { extractJson } from "./validate.ts";

/** A completion that may carry an image (OpenAI-style content parts). */
export type CompleteAny = (model: string, messages: unknown[]) => Promise<{ text: string }>;

export const CHECKER_SYSTEM = `You check paper-cutout pieces for a holiday card maker. You see one piece, cut from coloured paper, on a plain card. Judge only whether it reads clearly as what was asked, and whether the named change (if any) is visible. Ignore style choices that are reasonable. Answer with one JSON object: {"pass": true|false, "sees": "what you see, in a few words", "reason": "why it fails, in one sentence; empty when it passes"}`;

/** PNG of a single piece on a cream card, centred on its viewBox. */
export async function pieceImage(asset: Asset, size = 384) {
  const svg = renderPicture({
    width: 220, height: 220, background: "cream", style: "shadowbox",
    pieces: [{ id: asset.id, asset, x: 110, y: 110 + (asset.anchor[1] - 100), scale: 1, layer: 3 }],
  });
  return rasterise(svg, size);
}

export type CheckResult = { pass: boolean; sees: string; reason: string; ms: number };

export async function checkPiece(complete: CompleteAny, asset: Asset, asked: string, model = "default"): Promise<CheckResult> {
  const started = Date.now();
  const png = await pieceImage(asset);
  const url = `data:image/png;base64,${Buffer.from(png).toString("base64")}`;
  const reply = await complete(model, [
    { role: "system", content: CHECKER_SYSTEM },
    { role: "user", content: [
      { type: "text", text: `Asked for: ${asked}` },
      { type: "image_url", image_url: { url } },
    ] },
  ]);
  try {
    const o = extractJson(reply.text) as { pass?: unknown; sees?: unknown; reason?: unknown };
    return { pass: o.pass === true, sees: String(o.sees ?? ""), reason: String(o.reason ?? ""), ms: Date.now() - started };
  } catch {
    return { pass: false, sees: "", reason: `unreadable checker reply: ${reply.text.slice(0, 200)}`, ms: Date.now() - started };
  }
}
