import { blob, poly } from "../../src/paper/shapes.ts";
import type { Asset } from "../../src/paper/types.ts";

// A small cottage with a snowy roof and a lit window. 200x200, base on y=180.
export const cottage: Asset = {
  id: "cottage",
  name: "Cottage",
  tags: ["christmas", "winter", "house", "village", "cabin"],
  source: "starter",
  viewBox: [0, 0, 200, 200],
  anchor: [100, 180],
  parts: [
    { name: "chimney", shapes: [{ d: poly([128, 46], [144, 46], [144, 84], [128, 84]), paper: "cranberry" }] },
    { name: "walls", shapes: [
      { d: poly([42, 96], [158, 96], [158, 180], [42, 180]), paper: "kraft" },
      { d: poly([42, 170], [158, 170], [158, 180], [42, 180]), paper: "cocoa" },
    ] },
    { name: "roof", shapes: [{ d: poly([100, 40], [172, 104], [28, 104]), paper: "berry" }] },
    { name: "roof-snow", shapes: [
      { d: blob([100, 36], [140, 70], [176, 100], [166, 108], [150, 100], [136, 106], [120, 96], [100, 104], [80, 96], [64, 106], [50, 100], [34, 108], [24, 100], [60, 70]), paper: "snow" },
      { d: blob([126, 42], [146, 42], [148, 50], [124, 50]), paper: "snow" },
    ] },
    { name: "door", shapes: [
      { d: poly([88, 128], [112, 128], [112, 180], [88, 180]), paper: "pine" },
      { d: blob([86, 130], [100, 118], [114, 130]), paper: "pine" },
    ] },
    { name: "window", shapes: [
      { d: poly([54, 116], [78, 116], [78, 144], [54, 144]), paper: "mustard" },
      { d: poly([122, 116], [146, 116], [146, 144], [122, 144]), paper: "mustard" },
      { d: poly([65, 116], [67, 116], [67, 144], [65, 144]), paper: "cocoa" },
      { d: poly([54, 129], [78, 129], [78, 131], [54, 131]), paper: "cocoa" },
      { d: poly([133, 116], [135, 116], [135, 144], [133, 144]), paper: "cocoa" },
      { d: poly([122, 129], [146, 129], [146, 131], [122, 131]), paper: "cocoa" },
    ] },
    { name: "wreath", shapes: [
      { d: "M92,148 A8,8 0 1,0 108,148 A8,8 0 1,0 92,148 Z M96,148 A4,4 0 1,1 104,148 A4,4 0 1,1 96,148 Z", paper: "pine" },
      { d: poly([97, 154], [103, 154], [100, 158]), paper: "cranberry" },
    ] },
  ],
};
