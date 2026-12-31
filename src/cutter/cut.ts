// Cutting a new piece: one model call, the validator, and at most one retry
// with the validator's messages.
import type { Asset } from "../paper/types.ts";
import { CUTTER_SYSTEM, cutRequest, fixRequest } from "./prompt.ts";
import { checkAsset, extractJson } from "./validate.ts";

/** What the cutter needs from the loop: one completion on an alias. */
export type Complete = (
  model: string,
  messages: { role: "system" | "user" | "assistant"; content: string }[],
) => Promise<{ text: string }>;

export type CutResult =
  | { ok: true; asset: Asset; attempts: number; ms: number }
  | { ok: false; errors: string[]; attempts: number; ms: number; raw: string };

export type CutOptions = {
  /** A piece to vary: the new one must be clearly different from it. */
  differentFrom?: Asset;
  /** A whole piece to revise with a note, keeping what the note doesn't touch. */
  revise?: Asset;
  /** A picture the person sent to show how it should look (a data URL). */
  reference?: string;
};

export async function cutPiece(complete: Complete, what: string, id: string, model = "default", options: CutOptions = {}): Promise<CutResult> {
  const started = Date.now();
  const strip = (a: Asset) => JSON.stringify({ name: a.name, anchor: a.anchor, parts: a.parts });
  let request = cutRequest(what);
  if (options.differentFrom)
    request += `\n\nThis is the one they already have: ${strip(options.differentFrom)}\nMake yours clearly different from it: change at least two of the silhouette, the pose, the proportions, the papers and the pattern. Keep the same kind of thing.`;
  if (options.revise)
    request = `Here is a piece: ${strip(options.revise)}\n\nChange it as the person asks: "${what}". Keep everything the request doesn't touch: the same pose, size, anchor and part names where they still apply. Send the whole revised piece.`;
  // A reference picture goes along with the request: the model sees it.
  const first = options.reference
    ? ([{ type: "text", text: `${request}\n\nThe person sent the attached picture to show how it should look: follow its shapes, proportions, pose and colours closely (as cut paper, in our papers), so they'd say "yes, like that".` }, { type: "image_url", image_url: { url: options.reference } }] as unknown as string)
    : request;
  const messages: { role: "system" | "user" | "assistant"; content: string }[] = [
    { role: "system", content: CUTTER_SYSTEM },
    { role: "user", content: first },
  ];
  let raw = "";
  let errors: string[] = [];
  for (let attempt = 1; attempt <= 2; attempt++) {
    raw = (await complete(model, messages)).text;
    try {
      const checked = checkAsset(extractJson(raw), id);
      if (checked.ok) return { ok: true, asset: checked.value, attempts: attempt, ms: Date.now() - started };
      errors = checked.errors;
    } catch (error) {
      errors = [`the reply was not valid JSON: ${(error as Error).message}`];
    }
    messages.push({ role: "assistant", content: raw }, { role: "user", content: fixRequest(errors) });
  }
  return { ok: false, errors, attempts: 2, ms: Date.now() - started, raw: raw.slice(0, 2000) };
}
