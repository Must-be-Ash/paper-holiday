import { blob, poly } from "../../src/paper/shapes.ts";
import type { Asset } from "../../src/paper/types.ts";

// Wide backdrop pieces, 400x200 (two squares wide), for the back layers.
const wave = (y: number, amp: number, n: number, seed: number) => {
  const pts: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const x = (400 / n) * i;
    pts.push([x, y - amp * Math.abs(Math.sin(i * 1.7 + seed)) - amp * 0.4 * Math.sin(i * 0.9 + seed * 2)]);
  }
  return poly([0, 200], ...pts.map(([x, yy]) => [x, yy] as [number, number]), [400, 200]);
};
const smoothWave = (y: number, amp: number, seed: number) => {
  // Runs far below the anchor so hills never leave a gap above the next layer.
  const pts: [number, number][] = [[-20, 600]];
  for (let i = 0; i <= 8; i++) pts.push([i * 50, y - amp * (0.5 + 0.5 * Math.sin(i * 1.3 + seed))]);
  pts.push([420, 600]);
  return blob(...pts);
};

export const hillsFar: Asset = {
  id: "hills-far", name: "Far hills", tags: ["winter", "hills", "backdrop", "snow"], source: "starter",
  viewBox: [0, 0, 400, 200], anchor: [200, 200],
  parts: [{ name: "hills", shapes: [{ d: smoothWave(120, 40, 0.4), paper: "sky" }] }],
};

export const hillsNear: Asset = {
  id: "hills-near", name: "Snowy hills", tags: ["winter", "hills", "backdrop", "snow", "ground"], source: "starter",
  viewBox: [0, 0, 400, 200], anchor: [200, 200],
  parts: [{ name: "snow", shapes: [{ d: smoothWave(150, 26, 2.1), paper: "snow" }] }],
};

export const snowBank: Asset = {
  id: "snow-bank", name: "Snow bank", tags: ["winter", "snow", "ground", "foreground", "backdrop"], source: "starter",
  viewBox: [0, 0, 400, 200], anchor: [200, 200],
  parts: [{ name: "snow", shapes: [{ d: smoothWave(178, 14, 4.2), paper: "snow" }] }],
};

const star = (cx: number, cy: number, r: number) =>
  poly([cx, cy - r], [cx + r * 0.28, cy - r * 0.28], [cx + r, cy], [cx + r * 0.28, cy + r * 0.28],
    [cx, cy + r], [cx - r * 0.28, cy + r * 0.28], [cx - r, cy], [cx - r * 0.28, cy - r * 0.28]);

export const moon: Asset = {
  id: "moon", name: "Crescent moon", tags: ["night", "sky", "moon", "winter"], source: "starter",
  viewBox: [0, 0, 100, 100], anchor: [50, 50],
  parts: [{ name: "moon", shapes: [{ d: "M66,20 A34,34 0 1,0 66,80 A34,34 0 0,1 66,20 Z", paper: "cream" }] }],
};

export const stars: Asset = {
  id: "stars", name: "Stars", tags: ["night", "sky", "stars", "backdrop"], source: "starter",
  viewBox: [0, 0, 400, 200], anchor: [200, 100],
  parts: [{ name: "stars", shapes: [
    [30, 30, 6], [90, 70, 4], [150, 24, 5], [210, 60, 3.5], [262, 20, 6], [320, 76, 4], [370, 36, 5], [120, 110, 3], [300, 120, 3],
  ].map(([x, y, r]) => ({ d: star(x!, y!, r!), paper: "cream" })) }],
};
void wave;

export const sheet: Asset = {
  id: "sheet", name: "Paper sheet", tags: ["shape", "backdrop", "sky", "panel"], source: "starter",
  viewBox: [0, 0, 200, 200], anchor: [100, 200],
  parts: [{ name: "sheet", shapes: [{ d: poly([0, 0], [200, 0], [200, 200], [0, 200]), paper: "midnight" }] }],
};
