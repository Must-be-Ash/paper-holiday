// The chat's state and the one way to change the picture (commit).
import { STARTER_BY_ID } from "../../library/starter/index.ts";
import { applyOps, type Op, OpError, type OpContext, targetOf } from "../doc/ops.ts";
import { starterCard } from "../doc/starter-card.ts";
import type { Piece, Project } from "../doc/types.ts";
import type { Asset } from "../paper/types.ts";
import type { Cast, Sheet } from "./people.ts";

/** Phase 2 spike rows (kept for the spike commands). */
export type SpikeRow = { what: string; ok: boolean; ms: number; attempts: number; asset?: Asset; errors?: string[]; raw?: string };
export type Version = { id: string; name: string; at: string; project: Project };

export type PinStatus = "draft" | "queued" | "cutting" | "checking" | "ready" | "failed" | "accepted" | "undone";
export type Pin = {
  id: string;
  /** The number on the dot. */
  n: number;
  /** null: the background (sky, paper, the picture as a whole). */
  pieceId: string | null;
  part: string | null;
  /** Where it was dropped, in canvas units. */
  at: [number, number];
  note: string;
  status: PinStatus;
  /** The asset before and after the fix (piece pins). */
  before?: string;
  after?: string;
  /** What the checker saw, or why it failed. */
  checker?: string;
  error?: string;
};

export type JobStatus = "cutting" | "checking" | "done" | "failed";
export type Job = {
  id: string;
  label: string;
  status: JobStatus;
  error?: string;
  /** Put the new piece here when it's cut (describe a scene). */
  place?: Omit<Piece, "assetId">;
  /** More copies of the same cut piece (a row of houses). */
  more?: Omit<Piece, "assetId">[];
  /** Swap this piece's asset for the new one when it's cut. */
  replace?: string;
  /** The new asset, once done. */
  assetId?: string;
  /** The agent asked for it in a turn: it looks at the result when it lands. */
  ask?: boolean;
  /** A paper doll from the cast (photo). */
  cast?: boolean;
  /** The face (a cast sheet id) to glue into the doll when it's cut. */
  face?: string;
  /** A new costume for a photo doll: what it is now dressed as (picks the headgear). */
  costume?: string;
  /** The composition this cut belongs to: when all of a group lands, the layout is tidied. */
  group?: string;
};

export type AppState = {
  project: Project;
  /** This chat's generated assets (the shelf, and fixed pieces). */
  assets: Record<string, Asset>;
  undo: Project[];
  redo: Project[];
  versions: Version[];
  pins: Pin[];
  jobs: Job[];
  /** People and pets read from a photo, waiting to be cut. */
  cast?: Cast;
  /** Everyone read from earlier photos, so a doll keeps its name. */
  known?: Sheet[];
  /** What the person has selected in the picture ("background", or a piece). */
  selected?: { piece: string; part?: string };
  /** Face cut-outs by cast sheet id (data URLs), kept out of every view. */
  faces?: Record<string, string>;
  /** Which photo face (cast sheet id) each doll piece was made for. */
  dollFaces?: Record<string, string>;
  /** What the person asked for in this card's last few messages (the photo reader sees them). */
  asks?: string[];
  /** Pictures the person sent to show how something should look (no one in them). */
  refs?: { id: string; path: string; looks: string }[];
  /** Agent-made locks on dolls were cleared (a one-time migration). */
  locksFixed?: boolean;
  /** A tidy pass is running. */
  tidying?: boolean;
  /** Drafts for the card's inside message. */
  suggestions?: { tone: string; status: "writing" | "ready" | "failed"; options: string[] };
  spike: SpikeRow[];
};

export type Result = { ok: true } | { ok: false; error: string };
export const OK: Result = { ok: true };
export const UNDO_LIMIT = 100;
export const VERSION_LIMIT = 24;

export const fresh = (): AppState => ({ project: starterCard(), assets: {}, undo: [], redo: [], versions: [], pins: [], jobs: [], spike: [] });

export const assetIn = (app: AppState, id: string): Asset | undefined => app.assets[id] ?? STARTER_BY_ID.get(id);

/** Who a photo face belongs to. */
export const sheetOf = (app: AppState, id: string | undefined): Sheet | undefined =>
  id ? app.cast?.sheets.find((s) => s.id === id) ?? app.known?.find((s) => s.id === id) : undefined;

/** Remember this cast's people before the list is replaced. */
export function remember(app: AppState) {
  const now = app.cast?.sheets ?? [];
  if (now.length) app.known = [...(app.known ?? []).filter((k) => !now.some((s) => s.id === k.id)), ...now].slice(-24);
}

export const opContext = (app: AppState): OpContext => ({
  hasAsset: (id) => Boolean(assetIn(app, id)),
  partsOf: (id) => assetIn(app, id)?.parts.map((p) => p.name),
  isBackdrop: (id) => assetIn(app, id)?.tags.includes("backdrop") ?? false,
});

/** Apply ops as one undoable change. Returns an error message instead of throwing. */
export function commit(app: AppState, ops: Op[]): Result {
  try {
    const next = applyOps(app.project, ops, opContext(app));
    app.undo = [...app.undo, app.project].slice(-UNDO_LIMIT);
    app.redo = [];
    app.project = next;
    return OK;
  } catch (error) {
    if (error instanceof OpError) return { ok: false, error: error.message };
    throw error;
  }
}

/** Replace the whole picture as one undoable change (templates, versions). */
export function replaceProject(app: AppState, project: Project) {
  app.undo = [...app.undo, app.project].slice(-UNDO_LIMIT);
  app.redo = [];
  app.project = project;
}

/**
 * The scope guard for pins: a fix may only change the piece it points at
 * (or, for a background pin, only whole-picture ops and backdrop pieces).
 * Returns why the ops are refused, or undefined when they're in scope.
 */
export function outOfScope(app: AppState, pin: Pick<Pin, "pieceId">, ops: Op[]): string | undefined {
  for (const op of ops) {
    const targets = targetOf(op);
    if (pin.pieceId) {
      if (targets.length === 0) return `a fix to one piece can't change the whole picture (${op.op})`;
      if (targets.some((t) => t !== pin.pieceId)) return `a fix to "${pin.pieceId}" can't change "${targets.find((t) => t !== pin.pieceId)}"`;
      if (op.op === "add" || op.op === "remove" || op.op === "duplicate") return `a fix can't ${op.op} pieces`;
    } else {
      // A background pin: whole-picture ops, adding library pieces, and
      // recolouring backdrop pieces. Nothing that touches the person's pieces.
      if (op.op === "add" || op.op === "setBackground") continue;
      if (op.op === "recolour") {
        const piece = app.project.pieces.find((p) => p.id === op.id);
        if (piece && assetIn(app, piece.assetId)?.tags.includes("backdrop")) continue;
      }
      return `a background fix can't ${op.op}${"id" in op ? ` "${op.id}"` : ""}`;
    }
  }
  return undefined;
}

export const newId = (prefix: string) => `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
