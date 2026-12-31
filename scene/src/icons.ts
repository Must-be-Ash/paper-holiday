// Standard icons (Lucide, ISC licence), rendered as inline SVG strings.
import {
  ArrowDownToLine, ArrowUpToLine, Camera, Check, ChevronDown, ChevronUp, Copy, Download, Ellipsis, Film,
  FlipHorizontal2, History, Image, Layers, LayoutTemplate, LoaderCircle, Lock, LockOpen, Mail, Palette, Pause,
  Move, PaintBucket, Pin, Play, Plus, Printer, Redo2, Scissors, Search, Shapes, Snowflake, Sparkles, Trash2, Undo2, Waves, X,
} from "lucide";

type Node = [string, Record<string, string | number>, Node[]?];
const ICONS = {
  add: Shapes, plus: Plus, templates: LayoutTemplate, look: Palette, inside: Mail, versions: History,
  undo: Undo2, redo: Redo2, export: Download, pin: Pin, cut: Scissors, more: Ellipsis, flip: FlipHorizontal2,
  lock: Lock, unlock: LockOpen, copy: Copy, trash: Trash2, close: X, sparkles: Sparkles, snow: Snowflake,
  play: Play, pause: Pause, check: Check, image: Image, film: Film, print: Printer, front: ArrowUpToLine,
  back: ArrowDownToLine, up: ChevronUp, down: ChevronDown, motion: Waves, camera: Camera, search: Search,
  spinner: LoaderCircle, layers: Layers, paper: Palette, bucket: PaintBucket, move: Move,
} as const;
export type IconName = keyof typeof ICONS;

const attrs = (a: Record<string, string | number>) => Object.entries(a).map(([k, v]) => `${k}="${v}"`).join(" ");
const node = ([tag, a, children]: Node): string => `<${tag} ${attrs(a)}>${(children ?? []).map(node).join("")}</${tag}>`;

/** An icon as an SVG string, sized in px, stroke 1.75. */
export function icon(name: IconName, size = 18, cls = "") {
  const [, a, children] = ICONS[name] as unknown as Node;
  return node(["svg", { ...a, width: size, height: size, "stroke-width": 1.75, class: `i ${cls}`.trim(), "aria-hidden": "true" }, children]);
}
