// Builds a two-page card PDF the agent's way (resvg + Flate), with the inside
// page in Lilita One: bun tools/pdf-check.ts → local/spike/card.pdf
import { readFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { starterCard } from "../src/doc/starter-card.ts";
import { insideSvg } from "../src/export/inside.ts";
import { buildPdf, CARD_PAGE, rgbaToRgb } from "../src/export/pdf.ts";
import { BLEED, exportSvg } from "../src/export/picture.ts";
import { render } from "../src/paper/raster.ts";

const font = new Uint8Array(readFileSync(new URL("../assets/fonts/LilitaOne-Regular.ttf", import.meta.url)));
const page = async (svg: string) => {
  const img = await render(svg, { width: 1575, fonts: [font] });
  return { kind: "flate" as const, bytes: new Uint8Array(deflateSync(rgbaToRgb(img.pixels))), width: img.width, height: img.height };
};
const pages = [await page(exportSvg(starterCard(), () => undefined, { bleed: BLEED })),
  await page(insideSvg("Wishing you a warm and cozy holiday season, from all of us at the cabin"))];
await Bun.write("local/spike/card.pdf", buildPdf(pages, CARD_PAGE.width, CARD_PAGE.height));
await Bun.write("local/spike/inside.png", (await render(insideSvg("Wishing you a warm and cozy holiday season, from all of us at the cabin"), { width: 600, fonts: [font] })).png);
console.log("local/spike/card.pdf + inside.png");
