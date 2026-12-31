// Parts that belong together: "antlers" and "far-antler", "left-ear" and
// "right-ear". A fix to one is a fix to the pair, so they're re-cut together.
import type { Asset } from "../paper/types.ts";

const SIDES = /^(far|near|left|right|back|front|inner|outer|top|bottom|upper|lower)-/;
const stem = (name: string) => name.replace(SIDES, "").replace(/-?\d+$/, "").replace(/(es|s)$/, "");

/** The part and every part that shares its stem, in the asset's order. */
export function relatedParts(asset: Asset, part: string): string[] {
  const s = stem(part);
  const out = asset.parts.map((p) => p.name).filter((n) => n === part || stem(n) === s);
  return out.length ? out : [part];
}
