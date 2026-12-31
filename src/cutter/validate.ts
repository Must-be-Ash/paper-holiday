// Checks a model-cut asset before it touches the picture. Anything that fails
// goes back to the cutter once with these messages, then fails visibly.
import { PAPERS, isPaper } from "../paper/palette.ts";
import type { Asset, Part, Shape } from "../paper/types.ts";

export const LIMITS = {
  parts: 16,
  shapesPerPart: 12,
  shapes: 90,
  pathChars: 4000,
  min: -20,
  max: 220,
} as const;

const PART_NAME = /^[a-z][a-z0-9-]{0,30}$/;
const ALLOWED = /^[MLHVCSQTAZ0-9.,\s-]+$/;

export type Checked<T> = { ok: true; value: T } | { ok: false; errors: string[] };

/** The first {...} JSON object in a model's text (fenced or not). */
export function extractJson(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = fenced ? fenced[1]! : text;
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("no JSON object in the reply");
  return JSON.parse(body.slice(start, end + 1));
}

/** Validate one closed, filled path. */
export function checkPath(d: unknown, where: string, errors: string[]): string | undefined {
  if (typeof d !== "string" || !d.trim()) {
    errors.push(`${where}: "d" must be a non-empty string`);
    return undefined;
  }
  const s = d.trim().replace(/\s+/g, " ");
  if (s.length > LIMITS.pathChars) errors.push(`${where}: path is ${s.length} characters; keep it under ${LIMITS.pathChars}`);
  if (!ALLOWED.test(s)) errors.push(`${where}: use only absolute (uppercase) commands M L H V C S Q T A Z and numbers`);
  if (!s.startsWith("M")) errors.push(`${where}: a path starts with M`);
  if (!/Z$/.test(s)) errors.push(`${where}: every shape must be closed: end with Z`);
  // Every subpath after the first must follow a Z.
  const subpaths = s.split(/(?=M)/);
  if (subpaths.slice(0, -1).some((sp) => !/Z\s*$/.test(sp))) errors.push(`${where}: close each subpath with Z before the next M`);
  const nums = (s.match(/-?\d*\.?\d+/g) ?? []).map(Number);
  // Arc flags are 0/1 and radii are positive, so a plain range check is enough.
  if (nums.some((n) => !Number.isFinite(n) || n < LIMITS.min || n > LIMITS.max))
    errors.push(`${where}: keep every coordinate within ${LIMITS.min}..${LIMITS.max}`);
  return s;
}

export function checkShapes(raw: unknown, where: string, errors: string[]): Shape[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    errors.push(`${where}: "shapes" must be a non-empty array`);
    return [];
  }
  if (raw.length > LIMITS.shapesPerPart) errors.push(`${where}: ${raw.length} shapes; at most ${LIMITS.shapesPerPart} per part`);
  return raw.map((shape, i) => {
    const w = `${where} shape ${i + 1}`;
    const o = (shape ?? {}) as { d?: unknown; paper?: unknown };
    const d = checkPath(o.d, w, errors) ?? "";
    const paper = typeof o.paper === "string" ? o.paper : "";
    if (!isPaper(paper)) errors.push(`${w}: paper "${String(o.paper)}" is not in the palette (${PAPERS.join(", ")})`);
    return { d, paper };
  });
}

export function checkParts(raw: unknown, errors: string[]): Part[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    errors.push(`"parts" must be a non-empty array`);
    return [];
  }
  if (raw.length > LIMITS.parts) errors.push(`${raw.length} parts; at most ${LIMITS.parts}`);
  const seen = new Set<string>();
  const parts = raw.map((part, i) => {
    const o = (part ?? {}) as { name?: unknown; shapes?: unknown; pivot?: unknown };
    const name = typeof o.name === "string" ? o.name : "";
    if (!PART_NAME.test(name)) errors.push(`part ${i + 1}: name "${name}" must be lowercase-kebab, like "antlers" or "left-mitten"`);
    if (seen.has(name)) errors.push(`part "${name}" appears twice; part names are unique`);
    seen.add(name);
    const out: Part = { name, shapes: checkShapes(o.shapes, `part "${name}"`, errors) };
    if (Array.isArray(o.pivot) && o.pivot.length === 2 && o.pivot.every((n) => typeof n === "number"))
      out.pivot = [o.pivot[0] as number, o.pivot[1] as number];
    return out;
  });
  const total = parts.reduce((n, p) => n + p.shapes.length, 0);
  if (total > LIMITS.shapes) errors.push(`${total} shapes in all; at most ${LIMITS.shapes}`);
  return parts;
}

/** Validate a whole cut asset. The viewBox is always 0 0 200 200. */
export function checkAsset(raw: unknown, id: string): Checked<Asset> {
  const errors: string[] = [];
  const o = (raw ?? {}) as Record<string, unknown>;
  const name = typeof o.name === "string" && o.name.trim() ? o.name.trim().slice(0, 60) : "";
  if (!name) errors.push(`"name" is required`);
  const tags = Array.isArray(o.tags) ? o.tags.filter((t): t is string => typeof t === "string").slice(0, 12) : [];
  const anchor = Array.isArray(o.anchor) && o.anchor.length === 2 && o.anchor.every((n) => typeof n === "number")
    ? ([o.anchor[0], o.anchor[1]] as [number, number])
    : ([100, 190] as [number, number]);
  const parts = checkParts(o.parts, errors);
  if (errors.length) return { ok: false, errors };
  return { ok: true, value: { id, name, tags, source: "generated", viewBox: [0, 0, 200, 200], anchor, parts } };
}
