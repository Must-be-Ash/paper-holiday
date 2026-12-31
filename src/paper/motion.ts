// Idle motion, as pure functions of time, so the live scene (SVG animation)
// and a video frame at time t (computed transforms) agree. Every period
// divides LOOP, so a video of LOOP seconds loops seamlessly.
import type { Asset } from "./types.ts";

export const LOOP = 8; // seconds
export type MotionKind = "none" | "bob" | "sway" | "wiggle";
export const MOTIONS: MotionKind[] = ["none", "bob", "sway", "wiggle"];

/** What a piece does by default, from what it is. */
export function defaultMotion(asset: Pick<Asset, "tags" | "name">): MotionKind {
  const words = `${asset.tags.join(" ")} ${asset.name}`.toLowerCase();
  if (/backdrop|hills|ground|snow bank|sky|stars/.test(words)) return "none";
  if (/tree|forest|pine|grove|wreath|lights|garland/.test(words)) return "sway";
  if (/doll|person|people|santa|elf|snowman|animal|dog|cat|fox|bird|cardinal|reindeer|beagle|deer|pet|child|kid/.test(words)) return "bob";
  return "none";
}

/** Period in seconds of each motion (each divides LOOP). */
const PERIOD: Record<Exclude<MotionKind, "none">, number> = { bob: 2, sway: 4, wiggle: 1 };

/** The motion's transform at time t, in the asset's own units, about its anchor. */
export function motionAt(kind: MotionKind, amount: number, anchor: [number, number], t: number) {
  if (kind === "none") return "";
  const phase = (2 * Math.PI * t) / PERIOD[kind];
  const [ax, ay] = anchor;
  if (kind === "bob") return `translate(0 ${(-6 * amount * Math.abs(Math.sin(phase / 2))).toFixed(2)})`;
  const deg = (kind === "sway" ? 2.5 : 5) * amount * Math.sin(phase);
  return `rotate(${deg.toFixed(2)} ${ax} ${ay})`;
}

/** The same motion as a looping SVG animation (for the live scene). */
export function motionAnimation(kind: MotionKind, amount: number, anchor: [number, number], offset: number) {
  if (kind === "none") return "";
  const p = PERIOD[kind];
  const steps = 8;
  const values = Array.from({ length: steps + 1 }, (_, i) => {
    const tr = motionAt(kind, amount, anchor, (i / steps) * p);
    return kind === "bob" ? tr.replace(/^translate\((.*)\)$/, "$1") : tr.replace(/^rotate\((.*)\)$/, "$1");
  }).join(";");
  return `<animateTransform attributeName="transform" type="${kind === "bob" ? "translate" : "rotate"}" values="${values}" dur="${p}s" begin="-${(offset * p).toFixed(2)}s" repeatCount="indefinite"/>`;
}

/** Seeded random numbers, so snow is the same every time. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

/** Falling snow at time t: each flake falls exactly one picture height per loop. */
export function snowAt(width: number, height: number, t: number, count = 70) {
  const r = rng(7);
  const flakes: string[] = [];
  for (let i = 0; i < count; i++) {
    const x0 = r() * width, y0 = r() * height, size = 1.5 + r() * 3.5, sway = 4 + r() * 10, ph = r() * Math.PI * 2;
    const y = (y0 + (height * t) / LOOP) % height;
    const x = x0 + sway * Math.sin((2 * Math.PI * t) / LOOP * 2 + ph);
    flakes.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${size.toFixed(1)}" fill="#ffffff" opacity="${(0.55 + size / 12).toFixed(2)}"/>`);
  }
  return `<g pointer-events="none" data-snow="1">${flakes.join("")}</g>`;
}

/** Live snow: the same flakes, animated by the browser. */
export function snowLive(width: number, height: number, count = 70) {
  const r = rng(7);
  const flakes: string[] = [];
  for (let i = 0; i < count; i++) {
    const x0 = r() * width, y0 = r() * height, size = 1.5 + r() * 3.5;
    r(); r();
    const start = (y0 / height) * LOOP;
    flakes.push(`<circle cx="${x0.toFixed(1)}" cy="0" r="${size.toFixed(1)}" fill="#ffffff" opacity="${(0.55 + size / 12).toFixed(2)}"><animate attributeName="cy" from="${-size}" to="${height + size}" dur="${LOOP}s" begin="-${start.toFixed(2)}s" repeatCount="indefinite"/></circle>`);
  }
  return `<g pointer-events="none" data-snow="1">${flakes.join("")}</g>`;
}
