// "Put me in it": read a photo into character sheets, then cut paper dolls.
// The photo's bytes go to the reader call only; they never enter the state,
// the picture or an export.
import { readFileSync } from "node:fs";
import { join, normalize } from "node:path";
import { extractJson } from "../cutter/validate.ts";
import { FORMATS, type FormatId } from "../doc/formats.ts";
import type { Piece } from "../doc/types.ts";
import { isPaper } from "../paper/palette.ts";

export const KINDS = ["adult", "teen", "child", "toddler", "baby", "dog", "cat", "pet"] as const;
export type Kind = (typeof KINDS)[number];
export type Sheet = {
  id: string;
  /** What the person calls them: "You", "Ben", "Dog". */
  label: string;
  kind: Kind;
  /** Short, visible features: "dark messy hair", "round glasses", "green floral bandana". */
  features: string[];
  /** A skin paper token for people (skin-1 lightest … skin-6 darkest). */
  skin?: string;
  /** Where the face is (which photo, and the box as fractions of it). */
  photo?: number;
  face?: [number, number, number, number];
  /** The head's outline (hair, ears, jaw), as fractions of the photo. */
  outline?: [number, number][];
  /** The point between the eyes, and the nose tip, as fractions of the photo. */
  eyes?: [number, number];
  nose?: [number, number];
  /** The photo they came from (its path in the chat's files). */
  from?: string;
  include: boolean;
};
export type CastStatus = "reading" | "review" | "cutting" | "done" | "failed";
export type Cast = { status: CastStatus; sheets: Sheet[]; error?: string; photo?: string;
  /** What the person asked for with the photos: the card is built from it once the dolls are in. */
  words?: string;
  /** People added to a card that's already made: it isn't rebuilt around them. */
  adding?: boolean;
  /** How many sheets the last read added (they're at the end of the list). */
  readCount?: number };

export const READER_SYSTEM = `You look at a photo and describe each person and pet in it so they can be cut as simple paper dolls. Describe only what a paper doll can show: hair (colour, length, shape), facial hair, glasses (shape, frame colour), visible accessories (piercings, hats, scarves, collars, bandanas), clothing on top (colour, kind), and for pets the species, breed look, coat colours, ear shape and anything they wear. Do not guess names, ages in years, or anything about who they are. Use plain, short phrases.

Answer with one JSON object:
{"sheets": [{"label": "Person 1", "kind": "adult|teen|child|toddler|baby|dog|cat|pet", "features": ["dark brown messy medium-length hair", "full short beard", "septum ring", "black t-shirt"], "skin": "skin-1|skin-2|skin-3|skin-4|skin-5|skin-6", "photo": 1, "face": [0.5, 0.42, 0.2, 0.26], "outline": [[0.5, 0.15], [0.62, 0.18], …], "eyes": [0.5, 0.38], "nose": [0.5, 0.46]}]}
"outline" traces their FACE only, like cutting a face out of a photo for a face cut-out card: 16 to 28 points [x, y] as fractions of the photo, clockwise. For a person: along the hairline at the top of the forehead (not the hair above it), down past the temples and cheeks (inside the ears, not the ears), round the jaw and chin, including a beard, closing under the chin. No hair, no ears, no neck, no background. For a pet: across the top of the head just above the brows, down the sides of the face inside the ears (no ears), round the muzzle and chin. Follow the real edge closely; this line is where the photo is cut.
"eyes" is the point midway between their eyes and "nose" the tip of their nose, as [x, y] fractions of the photo: headgear is placed from these, so be exact.
"photo" is which photo they're in (1 = the first). "face" is the box around their head, as fractions of that photo's width and height: [centre x, centre y, half width, half height]. For a person, include the hair and ears; for a pet, the whole head with its ears. Be precise: this box is cut out of the photo and becomes the face of their paper doll.
Order them left to right as they appear, photo by photo. Leave "skin" out for pets. What the person asked for decides what each of them becomes, and it can be anything: a costume ("dressed as Dracula: black cape, tall collar"), a creature or a thing their face goes on ("as a slice of pizza", "as a gingerbread cookie", "as a pumpkin"). Add it to the features of whoever it's for, as the FIRST feature, starting "dressed as" for clothes or "as" for anything else, in their words plus the details that make it recognisable. Do exactly what they asked: never swap it for something else and never add a holiday they didn't name. If they name an occasion but nothing for someone to be, choose something that fits that occasion for each of them (Thanksgiving: a pilgrim for a person, a turkey for a pet; Halloween: a classic monster; Christmas: an elf for a person, a reindeer for a pet). With no occasion and nothing to be, leave it out: they stay in their own clothes. A pose they ask for ("waving", "sitting on a sled", "holding a cake") is its own feature, starting "pose:". If you see nobody, "sheets" is [].
A picture with no person or pet in it (a drawing, a cartoon, an object, a style they like) is a reference for how something should look: list it in "references" as {"photo": 2, "looks": "…"}, describing what it shows and how it's drawn in one plain sentence (shapes, proportions, colours, outlines), e.g. "a flat cartoon house: tall narrow blue walls, a steep red roof with a round tower, white trim, thick black outlines". Answer {"sheets": […], "references": […]}.`;

export const kindOf = (k: unknown): Kind => (KINDS as readonly string[]).includes(String(k)) ? (k as Kind) : "adult";

/** Parse the reader's reply into sheets (ids are added by the caller). */
export function parseSheets(text: string): Omit<Sheet, "id">[] {
  const o = extractJson(text) as { sheets?: unknown[] };
  return (o.sheets ?? []).slice(0, 8).map((s, i) => {
    const r = (s ?? {}) as Record<string, unknown>;
    const features = Array.isArray(r.features) ? r.features.filter((f): f is string => typeof f === "string").map((f) => f.slice(0, 60)).slice(0, 10) : [];
    const kind = kindOf(r.kind);
    const skin = typeof r.skin === "string" && isPaper(r.skin) && r.skin.startsWith("skin") ? r.skin : undefined;
    const face = Array.isArray(r.face) && r.face.length === 4 && r.face.every((n) => typeof n === "number" && n >= 0 && n <= 1) ? (r.face as [number, number, number, number]) : undefined;
    const photo = typeof r.photo === "number" && Number.isInteger(r.photo) && r.photo >= 1 ? r.photo : 1;
    const outline = parseOutline(r.outline);
    const eyes = parsePoint(r.eyes), nose = parsePoint(r.nose);
    return { label: typeof r.label === "string" && r.label.trim() ? r.label.trim().slice(0, 30) : `Person ${i + 1}`, kind, features, ...(skin ? { skin } : {}), ...(face ? { face, photo } : {}), ...(outline ? { outline, photo } : {}), ...(eyes ? { eyes } : {}), ...(nose ? { nose } : {}), include: true };
  });
}

/** Reference pictures the reader found (no one in them): which photo and how it looks. */
export function parseReferences(text: string): { photo: number; looks: string }[] {
  const o = extractJson(text) as { references?: unknown[] };
  return (Array.isArray(o.references) ? o.references : []).flatMap((r) => {
    const x = (r ?? {}) as Record<string, unknown>;
    const photo = typeof x.photo === "number" && Number.isInteger(x.photo) && x.photo >= 1 ? x.photo : 0;
    return photo && typeof x.looks === "string" && x.looks.trim() ? [{ photo, looks: x.looks.trim().slice(0, 300) }] : [];
  }).slice(0, 6);
}

/** A point as fractions of the photo. */
export const parsePoint = (v: unknown): [number, number] | undefined =>
  Array.isArray(v) && v.length === 2 && v.every((n) => typeof n === "number" && n >= 0 && n <= 1) ? (v as [number, number]) : undefined;

/** A usable outline: 8 to 60 points, all inside the photo. */
export function parseOutline(v: unknown): [number, number][] | undefined {
  if (!Array.isArray(v) || v.length < 8 || v.length > 60) return undefined;
  const pts = v.filter((p): p is [number, number] => Array.isArray(p) && p.length === 2 && p.every((n) => typeof n === "number" && n >= 0 && n <= 1));
  return pts.length === v.length ? pts : undefined;
}

export const OUTLINE_CHECK = `You check a cut line around a FACE in a photo. The pink line must follow the face only: the hairline at the top of the forehead (for a pet, just above the brows), the temples and cheeks inside the ears, the jaw and chin (a beard is part of the face), closing under the chin. No hair above the hairline, no ears, no neck, no background. Correct it: move points that sit in the hair, on the ears or out in the background onto the face's edge; add points where the line cuts the chin or cheeks short. Also find the two eyes and the nose tip exactly. "left_eye" and "right_eye" are named as you would see them if the head were upright and facing you (left_eye is on YOUR left), even when the head leans or lies on its side: they're used to set the head straight.
Answer with one JSON object: {"outline": [[x, y], …], "left_eye": [x, y], "right_eye": [x, y], "nose": [x, y]} with 16 to 28 outline points, clockwise, all as fractions of this picture's width and height.`;

export const FINDER_SYSTEM = `You find one face in a photo so it can be cut out for a paper card. Answer with one JSON object: {"outline": [[x, y], …], "eyes": [x, y], "nose": [x, y]}. "outline" is 16 to 28 points, clockwise, as fractions of the photo's width and height, tracing the FACE only: the hairline (for a pet, just above the brows), the temples and cheeks inside the ears, the jaw and chin (a beard is part of the face; for a pet the whole muzzle and lower jaw), closing under the chin. No ears, no neck, no background. "eyes" is the point midway between the eyes, "nose" the tip of the nose. If that face isn't in the photo, answer {"outline": null}.`;

/** Attached images' paths from a prompt ("- uploads/My photo 2.jpg (image/jpeg, 200 KB)").
 * Paths may hold spaces; the type in brackets ends them. */
export function attachedImages(text: string): string[] {
  return [...text.matchAll(/^- (.+?) \((image\/[a-z0-9+.-]+)/gim)].map((m) => m[1]!);
}

/** What the person wrote with the photo, without the attachment list. */
export const wordsWith = (text: string) => text.split(/\n\s*The person attached these files:/)[0]!.trim();

/** The file's place inside the files folder; refuses a path that leaves it. */
export function photoPath(filesRoot: string, path: string) {
  const clean = normalize(path);
  if (clean.startsWith("..") || clean.startsWith("/")) throw new Error("that path is outside the chat's files");
  return join(filesRoot, clean);
}

/** Wait until an upload is in the files folder (Agency pushes it shortly after it arrives). */
export async function waitForFile(filesRoot: string, path: string, timeoutMs = 60_000) {
  const { existsSync } = await import("node:fs");
  const full = photoPath(filesRoot, path);
  if (existsSync(full)) return;
  try {
    const proc = Bun.spawn(["agrt", "files", "wait", path], { stdout: "ignore", stderr: "ignore" });
    const timer = setTimeout(() => proc.kill(), timeoutMs);
    await proc.exited;
    clearTimeout(timer);
  } catch {
    // No agrt (a local run): poll instead.
  }
  const end = Date.now() + timeoutMs;
  while (!existsSync(full) && Date.now() < end) await Bun.sleep(500);
  if (!existsSync(full)) throw new Error("the photo didn't arrive in time; try attaching it again");
}

/** Read an uploaded file as a data URL, only from inside the files folder. */
export function photoUrl(filesRoot: string, path: string) {
  const bytes = readFileSync(photoPath(filesRoot, path));
  const clean = path;
  const type = /\.png$/i.test(clean) ? "image/png" : /\.webp$/i.test(clean) ? "image/webp" : "image/jpeg";
  return `data:${type};base64,${Buffer.from(bytes).toString("base64")}`;
}

const PERSON = new Set<Kind>(["adult", "teen", "child", "toddler", "baby"]);
/** Height as a share of the picture's height, by kind. */
const HEIGHT: Record<Kind, number> = { adult: 0.4, teen: 0.36, child: 0.3, toddler: 0.24, baby: 0.18, dog: 0.22, cat: 0.17, pet: 0.17 };

/** The cutter request for a doll whose head is their photo. */
function photoDollPrompt(s: Sheet) {
  const asked = s.features.find(isFigure);
  const own = s.features.filter((f) => /shirt|t-shirt|top|jacket|hoodie|sweater|jumper|dress|coat|collar|bandana|scarf/i.test(f)).join("; ");
  const pose = s.features.find((f) => f !== asked && /wav|sit|jump|hold|hug|point|run|fly|float|kneel|stand|pose|cheer|dance/i.test(f));
  return figurePrompt(`${asked ?? `dressed in their own clothes${own ? `: ${own}` : ""}`}${pose ? `; pose: ${pose}` : ""}`, !PERSON.has(s.kind));
}

/** A feature that says what someone becomes ("dressed as a pilgrim…", "as a slice of pizza…"). */
export const isFigure = (f: string) => /^\s*(dressed |as |in a )|costume|outfit/i.test(f);

export const isPerson = (kind: string) => PERSON.has(kind as Kind);

/** Clothes (a headless body) or a thing or creature the face goes on. */
const isClothes = (what: string) => /^\s*(dressed|wearing|in a |in their)/i.test(what);

/** The cutter request for what a photo face goes on: a headless costume body,
 * or the thing itself (a cookie, a pumpkin, a planet) with a spot for the face. */
export function figurePrompt(what: string, pet: boolean, as: "costume" | "thing" = isClothes(what) ? "costume" : "thing") {
  if (as === "thing")
    return `${what}, for a "put your face on it" card: a real photo of ${pet ? "their pet's" : "the person's"} face is placed on it afterwards, so it looks like the face belongs to it.
- Cut THE THING ITSELF, exactly as asked and instantly recognisable (food looks cooked and ready to eat, an object looks like the real object, a creature like that creature), seen from the angle that shows it best. It is not a person in a costume: no human body, arms or legs it doesn't have, no clothes, no face, no eyes.
- Add one small flat part named "neck", a short wide bar ON the thing (not sticking up above it) at the spot where the face's chin should go: where a face would naturally go: the middle of a round thing (a pumpkin, a cookie, a planet), the top of a long or tall thing (a hot dog, a bottle), in place of the head on a creature. The face is placed over it, so the face sits on the thing like its head.
- Fill the canvas, the thing big and the "neck" near the top centre. Name the parts a person would point at. Anchor at the middle of its base.`;
  const wear = /reindeer/i.test(what) ? " It wears a cosy brown reindeer onesie with a cream belly patch, a red scarf and little hoof mittens."
    : /santa/i.test(what) ? " It wears a red Santa suit with white fur trim, a black belt with a gold buckle, black boots."
    : /\belf|elves/i.test(what) ? " It wears a green elf tunic with a white fluffy collar and cuffs, a belt, red-and-white striped stockings and curled pointy elf shoes with bells."
    : " Every piece of clothing, shoe and accessory belongs to this costume and nothing else, in bold recognisable colours.";
  return `A costume BODY for a "put your face on it" card: ${what}.${wear}
- NO head, NO face, NO hair, NO hat. The body ends at the neck: a collar at the top centre that suits the costume, as wide as the shoulders, flat on top. A real photo of ${pet ? "their pet's" : "the person's"} face is placed on that collar afterwards.
- The pose they asked for, if any (waving, sitting, jumping, holding something); otherwise a lively dance pose: knees bent, one foot kicking out, arms flung out. Full body from collar to feet, standing on the ground.
- ${pet ? "Human-shaped, dancing on two legs (that's the joke), a little shorter and stockier." : "Human proportions for the body."}
- Fill the canvas: the collar near the top (y about 40), the feet at the bottom (y about 190).
- Name the parts a person would point at: collar, the main garment, belt, arms, hands, legs, shoes or boots, and each accessory by name. Anchor at the middle of the feet.`;
}

/** The cutter request for one doll; every doll in a family shares the style. */
export function dollPrompt(s: Sheet) {
  if (s.face) return photoDollPrompt(s);
  if (!PERSON.has(s.kind))
    return `A paper-doll ${s.kind === "pet" ? "pet" : s.kind} sitting, three-quarter view facing the viewer, friendly, simple dot eyes. It must look like this particular animal: ${s.features.join("; ")}. Name the parts a person would point at (ears, head, muzzle, body, tail, legs, collar or bandana…). It stands on the ground: anchor at the middle of its base.`;
  const age = { adult: "an adult", teen: "a teenager", child: "a young child", toddler: "a toddler", baby: "a baby" }[s.kind as "adult"];
  return `A paper doll of ${age}, standing, front view, full body, arms slightly out from the sides. Family-portrait style: a rounded head about ${s.kind === "adult" || s.kind === "teen" ? "a quarter" : "a third"} of the height, simple face (dot eyes, small nose, a small curved smile), skin in ${s.skin ?? "skin-2"} paper. It must look like this particular person: ${s.features.join("; ")}. Name the parts a person would point at: hair, face, eyes, nose, ears, beard or moustache if any, glasses if any, top, jacket if any, arms, hands, legs, shoes, and each accessory by name (septum-ring, hat, scarf…). It stands on the ground: anchor at the middle of its feet.`;
}

/** Where each doll goes: a row across the front, people behind pets. */
export function dollPlaces(sheets: Sheet[], format: FormatId): Omit<Piece, "assetId">[] {
  const { width: W, height: H } = FORMATS[format];
  const n = sheets.length;
  // A doll is about half as wide as it is tall: keep the row inside the card,
  // with a margin of half the widest doll on each side.
  const half = Math.max(...sheets.map((s) => HEIGHT[s.kind] * H * 0.28));
  const span = Math.min(W - 2 * half - W * 0.04, (n - 1) * W * 0.27);
  return sheets.map((s, i) => {
    const x = n === 1 ? W / 2 : W / 2 - span / 2 + (span * i) / (n - 1);
    const pet = !PERSON.has(s.kind);
    return {
      id: `doll-${s.id}`, layer: pet ? 4 : 3, x, y: H * (pet ? 0.97 : 0.93), scale: (HEIGHT[s.kind] * H) / 200,
      rot: 0, flipX: false, recolour: [], locked: false,
    };
  });
}
