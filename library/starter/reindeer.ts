import { band, blob, circle, ellipse, poly } from "../../src/paper/shapes.ts";
import type { Asset } from "../../src/paper/types.ts";

// A reindeer standing, facing right. 200x200, hooves on y=186.
const antler = (dx: number) =>
  [
    band([[146 + dx, 52], [142 + dx, 36], [134 + dx, 22], [130 + dx, 10]], 7, 3),
    band([[143 + dx, 38], [154 + dx, 28], [158 + dx, 16]], 5, 2.5),
    band([[137 + dx, 26], [124 + dx, 22], [116 + dx, 14]], 4.5, 2.2),
    band([[135 + dx, 20], [142 + dx, 8]], 4, 2),
  ].map((d) => ({ d, paper: dx === 0 ? "kraft" : "cocoa" }));

export const reindeer: Asset = {
  id: "reindeer",
  name: "Reindeer",
  tags: ["christmas", "animal", "reindeer", "winter"],
  source: "starter",
  viewBox: [0, 0, 200, 200],
  anchor: [100, 186],
  parts: [
    { name: "far-antler", shapes: antler(-10), pivot: [140, 54] },
    { name: "far-legs", pivot: [100, 128], shapes: [
      { d: band([[74, 128], [70, 156], [72, 184]], 9, 6), paper: "cocoa" },
      { d: band([[124, 128], [128, 156], [126, 184]], 9, 6), paper: "cocoa" },
    ] },
    { name: "tail", pivot: [50, 100], shapes: [{ d: blob([48, 96], [40, 92], [36, 100], [44, 106], [52, 104]), paper: "cream" }] },
    { name: "body", pivot: [100, 110], shapes: [
      { d: blob([52, 104], [70, 86], [104, 84], [138, 88], [152, 104], [146, 126], [112, 134], [76, 134], [56, 124]), paper: "cocoa" },
      { d: blob([78, 122], [104, 118], [130, 122], [120, 132], [90, 132]), paper: "cream" },
    ] },
    { name: "near-legs", pivot: [100, 128], shapes: [
      { d: band([[66, 124], [62, 156], [64, 184]], 10, 7), paper: "cocoa" },
      { d: band([[134, 124], [138, 156], [136, 184]], 10, 7), paper: "cocoa" },
    ] },
    { name: "hooves", shapes: [
      { d: poly([59, 180], [69, 180], [70, 187], [58, 187]), paper: "charcoal" },
      { d: poly([131, 180], [141, 180], [142, 187], [130, 187]), paper: "charcoal" },
      { d: poly([67, 180], [76, 180], [77, 186], [66, 186]), paper: "charcoal" },
      { d: poly([121, 180], [130, 180], [131, 186], [120, 186]), paper: "charcoal" },
    ] },
    { name: "head", pivot: [140, 96], shapes: [
      { d: blob([134, 100], [136, 78], [142, 62], [152, 54], [166, 56], [180, 64], [188, 72], [182, 80], [166, 80], [158, 92], [150, 104]), paper: "cocoa" },
    ] },
    { name: "antlers", shapes: antler(0), pivot: [148, 54] },
    { name: "ear", pivot: [150, 60], shapes: [{ d: blob([150, 64], [138, 60], [128, 64], [140, 70]), paper: "kraft" }] },
    { name: "eye", shapes: [{ d: circle(164, 66, 2.6), paper: "charcoal" }] },
    { name: "nose", shapes: [{ d: circle(187, 72, 5.5), paper: "cranberry" }] },
    { name: "collar", shapes: [
      { d: band([[134, 92], [146, 100], [156, 96]], 6), paper: "cranberry" },
      { d: circle(146, 106, 4.5), paper: "gold" },
    ] },
  ],
};
void ellipse;
