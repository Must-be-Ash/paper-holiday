import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

// The scene is one HTML document (scene-loop's `html`): everything inlined.
// Large binaries (fonts, textures) go through sceneApp's `assets` instead.
export default defineConfig({
  root: import.meta.dirname,
  base: "./",
  plugins: [viteSingleFile()],
  build: { outDir: "dist", emptyOutDir: true, assetsInlineLimit: 100_000_000 },
});
