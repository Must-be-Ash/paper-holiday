// Paper tokens. Shapes name a token; each style maps tokens to colours.
// Keep the list short: a constrained palette is what makes it read as paper.
import type { Paper } from "./types.ts";

export const PAPERS = [
  "snow", "cream", "kraft", "cocoa", "bark", "charcoal",
  "cranberry", "berry", "rose", "blush", "tangerine", "mustard", "gold",
  "moss", "pine", "spruce", "mint", "sky", "denim", "midnight", "plum",
  "skin-1", "skin-2", "skin-3", "skin-4", "skin-5", "skin-6",
] as const satisfies readonly Paper[];

export type PaperToken = (typeof PAPERS)[number];

/** Base colours: the sheet of paper itself. */
export const PAPER_COLOURS: Record<PaperToken, string> = {
  snow: "#f7f4ee", cream: "#efe3c8", kraft: "#c49a6c", cocoa: "#8a5a3b",
  bark: "#5b3a29", charcoal: "#2f2c2b",
  cranberry: "#b3262f", berry: "#7e1d2e", rose: "#e07a7f", blush: "#f2b8b0",
  tangerine: "#e8823a", mustard: "#d9a73a", gold: "#c9a24a",
  moss: "#7d9a4e", pine: "#2f6b45", spruce: "#1f4a3a", mint: "#a8d5ba",
  sky: "#9cc3dd", denim: "#3f6e9e", midnight: "#1c2a4a", plum: "#5c3a62",
  "skin-1": "#f6d6bd", "skin-2": "#e9b998", "skin-3": "#d39a72",
  "skin-4": "#a96f4a", "skin-5": "#7a4b30", "skin-6": "#4e2f1f",
};

export const isPaper = (value: string): value is PaperToken => value in PAPER_COLOURS;
