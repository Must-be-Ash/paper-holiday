// The picture as code owns it. The scene draws it; people and the agent change
// it only through ops (ops.ts). Asset geometry lives apart (the starter library,
// plus this chat's generated assets), so the document stays small.
import type { Recolour, Style } from "../paper/render.ts";
import type { Paper } from "../paper/types.ts";
import type { FormatId } from "./formats.ts";

export type Piece = {
  id: string;
  assetId: string;
  /** 0 = back … 4 = front. Order within a layer is array order. */
  layer: number;
  /** Where the asset's anchor sits, in canvas units. */
  x: number;
  y: number;
  scale: number;
  /** Extra horizontal stretch (backdrops widen with the format). Default 1. */
  stretch?: number;
  rot: number;
  flipX: boolean;
  recolour: Recolour[];
  locked: boolean;
  /** Idle motion (Phase 7). */
  motion?: { kind: "bob" | "wiggle" | "sway" | "none"; amount: number };
};

export type Project = {
  format: FormatId;
  style: Style;
  background: Paper;
  pieces: Piece[];
  /** The card's inside message (card format). */
  cardInside?: string;
  /** Falling snow over the picture. */
  snow?: boolean;
};
