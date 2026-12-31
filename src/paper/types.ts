// The paper vocabulary shared by the agent and the scene.
//
// An asset is style-neutral geometry: closed filled shapes, grouped into named
// parts, each shape coloured with a paper token. The renderer (shadow-box or
// torn collage) turns it into paper. A model cuts assets in exactly this form.

/** A paper colour token; the palette maps it to colours per style. */
export type Paper = string;

export type Matrix = [number, number, number, number, number, number];

/** One closed, filled shape: an SVG path `d` in the asset's viewBox. */
export type Shape = { d: string; paper: Paper };

/** A named part: what a pin can point at ("antlers", "nose"). */
export type Part = {
  name: string;
  shapes: Shape[];
  /** Where the part hinges, for motion (asset coordinates). */
  pivot?: [number, number];
  /** Moved, turned or resized after it was cut (SVG matrix a b c d e f). */
  matrix?: Matrix;
};

export type Asset = {
  id: string;
  name: string;
  tags: string[];
  source: "starter" | "generated";
  /** [minX, minY, width, height]; drawn in this order, first part at the back. */
  viewBox: [number, number, number, number];
  /** The point that sits on the ground or hangs from (asset coordinates). */
  anchor: [number, number];
  parts: Part[];
  /** Set on a piece made by fixing another (a pin): it stays off the shelf. */
  derivedFrom?: string;
  /** Photo cut-outs: part name → image (a data URL). The part's shape clips
   * the photo, like a face glued into a paper doll ("Elf Yourself"). */
  photos?: Record<string, string>;
  /** Photos fill their part's box exactly (an assembled doll's head). */
  photoExact?: boolean;
};
