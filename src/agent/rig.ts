// Doll assembly, "Elf Yourself" style, done in code so the pieces always fit:
// the model cuts only a costume body (no head); code puts the person's cut-out
// head on its collar, then the headgear (elf hat and ears, antler headband,
// Santa hat) exactly where it belongs relative to their eyes.
import { STARTER_BY_ID } from "../../library/starter/index.ts";
import { roughBox } from "../paper/render.ts";
import { band, blob, circle, poly } from "../paper/shapes.ts";
import type { Asset, Part, Shape } from "../paper/types.ts";

/** A head cut out of a photo, with where the eyes (and nose) are inside it. */
export type Head = {
  url: string;
  /** width ÷ height of the cut-out image. */
  aspect: number;
  /** Fractions of the image: the point between the eyes, and the nose tip. */
  eyes: [number, number];
  nose?: [number, number];
};

export type Gear = "elf" | "reindeer" | "santa" | "none";

/** Headgear for a costume; `fallback` when it names none we make. */
export function gearFor(features: string[], fallback: Gear = "none"): Gear {
  const t = features.join(" ").toLowerCase();
  if (/reindeer|antler/.test(t)) return "reindeer";
  if (/santa|father christmas/.test(t)) return "santa";
  if (/\belf|elves/.test(t)) return "elf";
  return fallback;
}

/** Which person's face a piece should carry: the one on its doll, or (for a
 * doll whose face was lost) the person it was cut for. */
export function faceForPiece(
  app: { faces?: Record<string, string>; dollFaces?: Record<string, string>; jobs: { face?: string; replace?: string; place?: { id: string } }[] },
  piece: { id: string },
  asset: { photos?: Record<string, string>; photoExact?: boolean } | undefined,
) {
  const own = faceOf(app.faces, asset);
  if (own) return own;
  const known = app.dollFaces?.[piece.id] ?? app.jobs.find((j) => j.face && (j.place?.id === piece.id || j.replace === piece.id))?.face;
  return known && app.faces?.[known] ? known : undefined;
}

/** Which person's face a photo doll carries (their cast sheet id). */
export function faceOf(faces: Record<string, string> | undefined, asset: { photos?: Record<string, string>; photoExact?: boolean } | undefined) {
  const url = asset?.photoExact ? asset.photos?.head : undefined;
  if (!url || !faces) return undefined;
  for (const [id, raw] of Object.entries(faces)) {
    try {
      if ((JSON.parse(raw) as Head).url === url) return id;
    } catch {
      if (raw === url) return id;
    }
  }
  return undefined;
}

// ---------- path maths ----------

/** Scale and move an absolute-command path: (x, y) → (x·k + dx, y·k + dy); mirror flips x about 0 first. */
export function movePath(d: string, k: number, dx: number, dy: number, mirror = false) {
  const tokens = d.match(/[MLHVCSQTAZ]|-?\d*\.?\d+(?:e-?\d+)?/gi) ?? [];
  const out: string[] = [];
  let cmd = "";
  let i = 0;
  const X = (x: number) => ((mirror ? -x : x) * k + dx).toFixed(1);
  const Y = (y: number) => (y * k + dy).toFixed(1);
  while (i < tokens.length) {
    const t = tokens[i]!;
    if (/[A-Z]/i.test(t)) {
      cmd = t.toUpperCase();
      out.push(cmd);
      i++;
      if (cmd === "Z") continue;
    }
    const n = () => Number(tokens[i++]);
    if (cmd === "H") out.push(X(n()));
    else if (cmd === "V") out.push(Y(n()));
    else if (cmd === "A") {
      const rx = n(), ry = n(), rot = n(), large = n(), sweep = n(), x = n(), y = n();
      out.push(`${(rx * k).toFixed(1)},${(ry * k).toFixed(1)} ${rot} ${large},${mirror ? 1 - sweep : sweep} ${X(x)},${Y(y)}`);
    } else {
      const pairs = { M: 1, L: 1, T: 1, C: 3, S: 2, Q: 2 }[cmd] ?? 1;
      const pts: string[] = [];
      for (let p = 0; p < pairs && i < tokens.length; p++) pts.push(`${X(n())},${Y(n())}`);
      out.push(pts.join(" "));
    }
  }
  return out.join(" ");
}

const extentOf = (parts: Part[]) => {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const p of parts) for (const s of p.shapes) {
    const b = roughBox(s.d);
    x0 = Math.min(x0, b.x0); y0 = Math.min(y0, b.y0); x1 = Math.max(x1, b.x1); y1 = Math.max(y1, b.y1);
  }
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
};

/** Fit a hat by its brim: the brim is w wide, centred on cx, its bottom at
 * `bottom`. (Not by the whole hat: a pom-pom hangs lower and to one side.) */
function fitParts(parts: Part[], w: number, cx: number, bottom: number, prefix = ""): Part[] {
  const brim = parts.filter((p) => /brim|trim|fur|band|cuff/.test(p.name));
  const e = extentOf(brim.length ? brim : parts);
  const k = w / e.w;
  const dx = cx - (e.x0 + e.w / 2) * k, dy = bottom - e.y1 * k;
  return parts.map((p) => ({ name: prefix + p.name, shapes: p.shapes.map((s) => ({ ...s, d: movePath(s.d, k, dx, dy) })) }));
}

// ---------- headgear ----------

function elfGear(x0: number, top: number, w: number, eyeY: number, skin: string): { behind: Part[]; over: Part[] } {
  const hat = STARTER_BY_ID.get("elf-hat")!;
  // The brim's bottom sits just under halfway from the top of the head to the eyes.
  // The face is cut at the hairline, so the brim covers the top of the forehead.
  const brimY = top + (eyeY - top) * 0.45;
  const over = fitParts(hat.parts, w * 1.3, x0 + w / 2, brimY, "hat-").map((p) => (p.name === "hat-hat" ? { ...p, name: "hat" } : p));
  // Pointy ears at eye level, behind the head.
  const ear = (side: -1 | 1): Shape => {
    const ex = side < 0 ? x0 + w * 0.08 : x0 + w * 0.92;
    const tip: [number, number] = [ex + side * w * 0.42, eyeY - w * 0.32];
    return { d: poly([ex, eyeY - w * 0.12], tip, [ex + side * w * 0.04, eyeY + w * 0.16]), paper: skin };
  };
  return { behind: [{ name: "elf-ears", shapes: [ear(-1), ear(1)] }], over };
}

function santaGear(x0: number, top: number, w: number, eyeY: number) {
  const santa = STARTER_BY_ID.get("santa")!;
  const hatParts = santa.parts.filter((p) => /^hat|pom/.test(p.name));
  const brimY = top + (eyeY - top) * 0.45;
  return { behind: [] as Part[], over: fitParts(hatParts, w * 1.2, x0 + w / 2, brimY, "santa-") };
}

function reindeerGear(x0: number, top: number, w: number, eyeY: number, nose?: [number, number]) {
  const deer = STARTER_BY_ID.get("reindeer")!;
  const antlers = deer.parts.find((p) => p.name === "antlers")!;
  // The band crosses the head a quarter of the way to the eyes: never on them.
  const bandY = top + (eyeY - top) * 0.12;
  const l = x0 + w * 0.08, r = x0 + w * 0.92, cx = x0 + w / 2;
  const headband: Part = { name: "headband", shapes: [{ d: band([[l, bandY + w * 0.1], [cx - w * 0.25, bandY - w * 0.02], [cx, bandY - w * 0.05], [cx + w * 0.25, bandY - w * 0.02], [r, bandY + w * 0.1]], w * 0.07), paper: "cocoa" }] };
  const e = extentOf([antlers]);
  const k = (w * 0.55) / e.h;
  // Left antler is the drawing mirrored; both rise from the band.
  const root = bandY + w * 0.06; // rooted behind the band, not resting above it
  const right = antlers.shapes.map((s) => ({ ...s, paper: "kraft", d: movePath(s.d, k, cx + w * 0.22 - (e.x0 + e.w * 0.2) * k, root - e.y1 * k) }));
  const left = antlers.shapes.map((s) => ({ ...s, paper: "kraft", d: movePath(s.d, k, cx - w * 0.22 + (e.x0 + e.w * 0.2) * k, root - e.y1 * k, true) }));
  const over: Part[] = [{ name: "antlers", shapes: [...left, ...right] }, headband];
  if (nose) over.push({ name: "red-nose", shapes: [{ d: circle(nose[0], nose[1], w * 0.075), paper: "cranberry" }] });
  return { behind: [] as Part[], over };
}

// ---------- assembly ----------

/** Put a head and its headgear on a costume body cut with no head. */
export function assembleDoll(body: Asset, head: Head, opts: { gear: Gear; skin?: string; pet?: boolean }): Asset {
  const e = extentOf(body.parts);
  // The neck is the top centre of the collar (raised arms can reach higher:
  // they don't count). Without a collar, the torso; then the body's top.
  // A thing (a cookie, a pumpkin) marks the face's spot with a part
  // named "neck": the face sits ON the thing there, and the marker goes.
  const marker = body.parts.some((p) => /collar/.test(p.name)) ? undefined : body.parts.find((p) => p.name === "neck");
  const rest = marker ? body.parts.filter((p) => p !== marker) : body.parts;
  const neckPart = marker ?? body.parts.find((p) => /collar|neck|scarf/.test(p.name))
    ?? body.parts.find((p) => /tunic|torso|suit|onesie|coat|top|body|jacket|shirt/.test(p.name));
  const n = neckPart ? extentOf([neckPart]) : e;
  const neckX = n.x0 + n.w / 2, neckY = marker ? n.y1 : n.y0;
  const bodyH = Math.max(e.y1 - neckY, e.h * 0.5);
  // A bobblehead: the head is about 45% of the body's height (Elf Yourself proportions).
  const hh = bodyH * (opts.pet ? 0.62 : 0.6);
  // The chin tucks well into the collar: no gap.
  return { ...dress(body, rest, head, { x: neckX, chin: neckY + hh * 0.2, h: hh }, opts), anchor: [neckX, e.y1] };
}

/** Parts that code adds with a head; they're taken off before it's put on again. */
const GEAR_PART = /^(face|head|elf-ears|hat|hat-.*|santa-.*|headband|red-nose)$/;

/** The headgear a doll wears now. */
export function gearOf(asset: Asset): Gear {
  const has = (n: string) => asset.parts.some((p) => p.name === n);
  return has("headband") ? "reindeer" : asset.parts.some((p) => p.name.startsWith("santa-")) ? "santa" : has("elf-ears") ? "elf" : "none";
}

/** Put a photo doll's head on again (turned, resized, moved, another one), with
 * its headgear fitted to it. The body is untouched. */
export function refitHead(doll: Asset, head: Head, opts: { gear: Gear; nose: boolean; skin?: string; size?: number; dx?: number; dy?: number }): Asset {
  const old = extentOf(doll.parts.filter((p) => p.name === "head"));
  const was = gearOf(doll);
  const antlers = was === "reindeer" ? doll.parts.findLastIndex((p) => p.name === "antlers") : -1;
  const rest = doll.parts.filter((p, i) => i !== antlers && !GEAR_PART.test(p.name));
  // The same area of face as before, whatever its new shape.
  const h = Math.sqrt((old.w * old.h) / head.aspect) * (opts.size ?? 1);
  const seat = { x: old.x0 + old.w / 2 + (opts.dx ?? 0), chin: old.y1 + (opts.dy ?? 0), h };
  const { nose, ...bare } = head;
  return dress(doll, rest, opts.nose && nose ? { ...bare, nose } : bare, seat, opts);
}

function dress(body: Asset, rest: Part[], head: Head, seat: { x: number; chin: number; h: number }, opts: { gear: Gear; skin?: string }): Asset {
  const { chin, h: hh } = seat;
  const hw = hh * head.aspect;
  const hx0 = seat.x - hw / 2;
  const top = chin - hh;
  const eyeY = top + head.eyes[1] * hh;
  const nose: [number, number] | undefined = head.nose ? [hx0 + head.nose[0] * hw, top + head.nose[1] * hh] : undefined;
  const g = opts.gear === "reindeer" ? reindeerGear(hx0, top, hw, eyeY, nose)
    : opts.gear === "santa" ? santaGear(hx0, top, hw, eyeY)
    : opts.gear === "elf" ? elfGear(hx0, top, hw, eyeY, opts.skin ?? "skin-2")
    : { behind: [] as Part[], over: [] as Part[] };
  // The head is a part whose shape is its box; the renderer puts the photo in it exactly.
  const headPart: Part = { name: "head", shapes: [{ d: poly([hx0, top], [hx0 + hw, top], [hx0 + hw, chin], [hx0, chin]), paper: "snow" }] };
  // Antlers the cutter drew on the body would be a second pair.
  const parts = [...g.behind, ...rest.filter((p) => !/^(face|head)$/.test(p.name) && !(opts.gear === "reindeer" && /antler/.test(p.name))), headPart, ...g.over];
  const all = extentOf(parts);
  const pad = 6;
  return {
    ...body,
    viewBox: [Math.floor(all.x0 - pad), Math.floor(all.y0 - pad), Math.ceil(all.w + 2 * pad), Math.ceil(all.h + 2 * pad)],
    parts,
    photos: { head: head.url },
    photoExact: true,
  };
}
void blob;
