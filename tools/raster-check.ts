// Rasterise the sample card in both styles to local/spike/raster-*.png.
import { renderPicture } from "../src/paper/render.ts";
import { rasterise } from "../src/paper/raster.ts";
import { sampleCard } from "./spike-sheet.ts";

for (const style of ["shadowbox", "mixed"] as const) {
  const t = performance.now();
  const png = await rasterise(renderPicture(sampleCard(style)), 700);
  await Bun.write(new URL(`../local/spike/raster-${style}.png`, import.meta.url), png);
  console.log(style, png.length, "bytes", Math.round(performance.now() - t), "ms");
}
