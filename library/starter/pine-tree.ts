import { poly } from "../../src/paper/shapes.ts";
import type { Asset } from "../../src/paper/types.ts";

// A layered pine tree. 200x200, trunk on y=192.
const tier = (y: number, half: number, h: number, paper: string) => ({
  d: poly([100, y - h], [100 + half, y], [100 + half * 0.55, y - 2], [100 + half * 0.7, y + 6],
    [100 - half * 0.7, y + 6], [100 - half * 0.55, y - 2], [100 - half, y]),
  paper,
});

export const pineTree: Asset = {
  id: "pine-tree",
  name: "Pine tree",
  tags: ["christmas", "winter", "tree", "forest", "nature"],
  source: "starter",
  viewBox: [0, 0, 200, 200],
  anchor: [100, 192],
  parts: [
    { name: "trunk", shapes: [{ d: poly([92, 160], [108, 160], [110, 192], [90, 192]), paper: "bark" }] },
    { name: "boughs", pivot: [100, 160], shapes: [
      tier(164, 70, 56, "spruce"),
      tier(128, 56, 52, "pine"),
      tier(94, 42, 48, "spruce"),
      tier(62, 28, 44, "pine"),
    ] },
    { name: "snow", shapes: [
      { d: poly([100, 18], [110, 34], [104, 32], [100, 38], [95, 32], [90, 34]), paper: "snow" },
    ] },
  ],
};
