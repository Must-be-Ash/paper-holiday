// Re-cutting one part of a piece. The model sees the whole piece for context
// but returns only the target part's shapes; code splices them into a copy.
// Nothing outside the part can change: that is the scope rule, by construction.
import type { Asset, Part } from "../paper/types.ts";
import type { Complete } from "./cut.ts";
import { CUTTER_SYSTEM, fixRequest } from "./prompt.ts";
import { checkShapes, extractJson } from "./validate.ts";

export type PartResult =
  | { ok: true; asset: Asset; part: Part; attempts: number; ms: number }
  | { ok: false; errors: string[]; attempts: number; ms: number; raw: string };

/** The bounding box of a part, from its path numbers (absolute coordinates). */
export function partBox(part: Part) {
  const nums = part.shapes.flatMap((s) => (s.d.match(/-?\d*\.?\d+/g) ?? []).map(Number));
  const xs = nums.filter((_, i) => i % 2 === 0), ys = nums.filter((_, i) => i % 2 === 1);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}

export const partsRequest = (asset: Asset, names: string[], note: string, point?: [number, number]) => {
  const spans = names.map((n) => {
    const b = partBox(asset.parts.find((p) => p.name === n)!);
    return `"${n}" spans x ${b.x0.toFixed(0)}–${b.x1.toFixed(0)}, y ${b.y0.toFixed(0)}–${b.y1.toFixed(0)}`;
  }).join("; ");
  const neighbours = asset.parts.filter((p) => !names.includes(p.name)).map((p) => p.name).join(", ");
  const which = names.length === 1 ? `only the part "${names[0]}"` : `only the parts ${names.map((n) => `"${n}"`).join(" and ")} (they belong together: change them the same way)`;
  const answer = names.length === 1
    ? `{"shapes": [{"d": "...", "paper": "..."}]}`
    : `{"parts": {${names.map((n) => `"${n}": [{"d": "...", "paper": "..."}]`).join(", ")}}}`;
  return `Here is a piece: ${JSON.stringify({ name: asset.name, anchor: asset.anchor, parts: asset.parts })}

Re-cut ${which}. The person's note: "${note}".${point ? ` They pointed at (${point[0].toFixed(0)}, ${point[1].toFixed(0)}).` : ""}

- Every other part (${neighbours || "none"}) stays exactly as it is; you can't change them.
- Keep each part where it joins the rest of the piece (${spans}). Its base must still touch or overlap the same neighbours, unless the note asks to move it.
- Keep size and papers unless the note asks otherwise.
- Make the change clearly visible: the person asked for it.

Answer with one JSON object and nothing else: ${answer}`;
};

export const partRequest = (asset: Asset, partName: string, note: string, point?: [number, number]) => partsRequest(asset, [partName], note, point);

export async function recutPart(
  complete: Complete, asset: Asset, partName: string, note: string, point?: [number, number], model = "default",
): Promise<PartResult> {
  const r = await recutParts(complete, asset, [partName], note, point, model);
  return r.ok ? { ...r, part: r.asset.parts.find((p) => p.name === partName)! } : r;
}

export type PartsResult =
  | { ok: true; asset: Asset; attempts: number; ms: number }
  | { ok: false; errors: string[]; attempts: number; ms: number; raw: string };

/** Re-cut several parts together (a pair); every other part is kept as is. */
export async function recutParts(
  complete: Complete, asset: Asset, names: string[], note: string, point?: [number, number], model = "default", extra?: string,
): Promise<PartsResult> {
  const started = Date.now();
  const missing = names.filter((n) => !asset.parts.some((p) => p.name === n));
  if (missing.length) return { ok: false, errors: [`no part ${missing.map((m) => `"${m}"`).join(", ")}`], attempts: 0, ms: 0, raw: "" };
  const messages: { role: "system" | "user" | "assistant"; content: string }[] = [
    { role: "system", content: CUTTER_SYSTEM },
    { role: "user", content: partsRequest(asset, names, note, point) + (extra ? `\n\n${extra}` : "") },
  ];
  let raw = "";
  let errors: string[] = [];
  for (let attempt = 1; attempt <= 2; attempt++) {
    raw = (await complete(model, messages)).text;
    errors = [];
    try {
      const o = extractJson(raw) as { shapes?: unknown; parts?: Record<string, unknown> };
      const fresh = new Map<string, Part["shapes"]>();
      if (names.length === 1) fresh.set(names[0]!, checkShapes(o.shapes ?? o.parts?.[names[0]!], `part "${names[0]}"`, errors));
      else for (const n of names) fresh.set(n, checkShapes(o.parts?.[n], `part "${n}"`, errors));
      if (!errors.length) {
        // Only the named parts change; everything else is the original, by construction.
        const parts = asset.parts.map((p) => (fresh.has(p.name) ? { ...p, shapes: fresh.get(p.name)! } : p));
        return { ok: true, asset: { ...asset, parts }, attempts: attempt, ms: Date.now() - started };
      }
    } catch (error) {
      errors = [`the reply was not valid JSON: ${(error as Error).message}`];
    }
    messages.push({ role: "assistant", content: raw }, { role: "user", content: fixRequest(errors) });
  }
  return { ok: false, errors, attempts: 2, ms: Date.now() - started, raw: raw.slice(0, 2000) };
}
