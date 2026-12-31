// Canvas formats, in canvas units (the renderer's coordinates). Exports scale
// these to pixels; the card is 5x7 inches (print adds bleed at export).
//
// `safe` is the inset to keep important pieces inside: the card's print trim
// (¼ inch at 140 units per inch), the phone's clock and dock, and a small
// margin elsewhere. [top, right, bottom, left]
export const FORMATS = {
  card: { label: "Card", width: 700, height: 980, safe: [35, 35, 35, 35] },
  square: { label: "Square", width: 900, height: 900, safe: [30, 30, 30, 30] },
  phone: { label: "Phone", width: 720, height: 1280, safe: [200, 30, 170, 30] },
  wide: { label: "Wide", width: 1200, height: 675, safe: [30, 30, 30, 30] },
} as const;

export type FormatId = keyof typeof FORMATS;
export const FORMAT_IDS = Object.keys(FORMATS) as FormatId[];
export const isFormat = (v: unknown): v is FormatId => typeof v === "string" && v in FORMATS;
