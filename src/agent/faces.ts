// Face cut-outs, "Elf Yourself" style: the face region of the person's photo,
// cropped to a small JPEG that a paper doll's face opening shows. Done in the
// agent with resvg (to place and scale the photo) and jpeg-js (to encode), so
// no image model and no browser are involved.
import jpeg from "jpeg-js";
import { render } from "../paper/raster.ts";
import type { Head } from "./rig.ts";

/** A face in a photo, as fractions of the photo's width and height:
 * centre x, centre y, half-width, half-height (ears and hair included). */
export type FaceBox = [number, number, number, number];

/** The pixel size of a PNG or JPEG, read from its header. */
export function imageSize(bytes: Uint8Array): { width: number; height: number } {
  // PNG: IHDR right after the signature.
  if (bytes[0] === 0x89 && bytes[1] === 0x50) {
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    return { width: v.getUint32(16), height: v.getUint32(20) };
  }
  // JPEG: walk the segments to the first start-of-frame.
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    let i = 2;
    while (i + 9 < bytes.length) {
      if (bytes[i] !== 0xff) {
        i++;
        continue;
      }
      const marker = bytes[i + 1]!;
      const len = (bytes[i + 2]! << 8) | bytes[i + 3]!;
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc)
        return { height: (bytes[i + 5]! << 8) | bytes[i + 6]!, width: (bytes[i + 7]! << 8) | bytes[i + 8]! };
      i += 2 + len;
    }
  }
  throw new Error("not a PNG or JPEG photo");
}

/** Crop the face (with a margin) to a small JPEG data URL. The doll's face
 * opening clips it to its own shape when drawn. */
export async function cropFace(bytes: Uint8Array, mime: string, box: FaceBox, out = { width: 180, height: 216 }) {
  const { width: W, height: H } = imageSize(bytes);
  const [cx, cy, rx, ry] = box.map((n) => Math.max(0, Math.min(1, n))) as FaceBox;
  // The crop: the face box grown by 15%, at the output's aspect ratio.
  let cw = Math.max(rx * W * 2 * 1.15, 8), ch = Math.max(ry * H * 2 * 1.15, 8);
  const aspect = out.width / out.height;
  if (cw / ch > aspect) ch = cw / aspect;
  else cw = ch * aspect;
  const x0 = cx * W - cw / 2, y0 = cy * H - ch / 2;
  const k = out.width / cw;
  const href = `data:${mime};base64,${Buffer.from(bytes).toString("base64")}`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${out.width}" height="${out.height}" viewBox="0 0 ${out.width} ${out.height}">` +
    `<image href="${href}" x="${(-x0 * k).toFixed(2)}" y="${(-y0 * k).toFixed(2)}" width="${(W * k).toFixed(2)}" height="${(H * k).toFixed(2)}" preserveAspectRatio="none"/></svg>`;
  const img = await render(svg, { width: out.width });
  const jpg = jpeg.encode({ data: Buffer.from(img.pixels), width: img.width, height: img.height }, 82);
  return `data:image/jpeg;base64,${Buffer.from(jpg.data).toString("base64")}`;
}

/** A head outline: points around the hair, ears and jaw, as fractions of the photo. */
export type Outline = [number, number][];

/** The photo, cut along the outline like scissors would, with a white paper
 * edge, on a transparent PNG. */
export async function cutFace(bytes: Uint8Array, mime: string, outline: Outline, maxSide = 240) {
  const { width: W, height: H } = imageSize(bytes);
  const pts = outline.map(([x, y]) => [x * W, y * H] as [number, number]);
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const pad = 0.06 * Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  const x0 = Math.min(...xs) - pad, y0 = Math.min(...ys) - pad;
  const cw = Math.max(...xs) - Math.min(...xs) + 2 * pad, ch = Math.max(...ys) - Math.min(...ys) + 2 * pad;
  const k = maxSide / Math.max(cw, ch);
  const ow = Math.round(cw * k), oh = Math.round(ch * k);
  const poly = pts.map(([x, y]) => `${((x - x0) * k).toFixed(1)},${((y - y0) * k).toFixed(1)}`).join(" ");
  const href = `data:${mime};base64,${Buffer.from(bytes).toString("base64")}`;
  const edge = Math.max(3, Math.round(maxSide / 45));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${ow}" height="${oh}" viewBox="0 0 ${ow} ${oh}">` +
    `<defs><clipPath id="c"><polygon points="${poly}"/></clipPath></defs>` +
    `<polygon points="${poly}" fill="#fbf8f2" stroke="#fbf8f2" stroke-width="${edge * 2}" stroke-linejoin="round"/>` +
    `<image href="${href}" x="${(-x0 * k).toFixed(2)}" y="${(-y0 * k).toFixed(2)}" width="${(W * k).toFixed(2)}" height="${(H * k).toFixed(2)}" preserveAspectRatio="none" clip-path="url(#c)"/></svg>`;
  const img = await render(svg, { width: ow, transparent: true });
  // Where a point of the photo (fractions) lands in the cut-out (fractions).
  const map = ([fx, fy]: [number, number]): [number, number] => [(fx * W - x0) / cw, (fy * H - y0) / ch];
  return { url: `data:image/png;base64,${Buffer.from(img.png).toString("base64")}`, aspect: ow / oh, map };
}

/** A close-up of the head with the outline drawn on it, for the model to check
 * and correct. `back` turns a point of the close-up into one of the photo. */
export async function outlineProof(bytes: Uint8Array, mime: string, outline: Outline, size = 640) {
  const { width: W, height: H } = imageSize(bytes);
  const xs = outline.map((p) => p[0] * W), ys = outline.map((p) => p[1] * H);
  const grow = 0.45 * Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  const x0 = Math.max(0, Math.min(...xs) - grow), y0 = Math.max(0, Math.min(...ys) - grow);
  const w = Math.max(8, Math.min(W, Math.max(...xs) + grow) - x0), h = Math.max(8, Math.min(H, Math.max(...ys) + grow) - y0);
  const local: Outline = outline.map(([x, y]) => [(x * W - x0) / w, (y * H - y0) / h]);
  const href = `data:${mime};base64,${Buffer.from(bytes).toString("base64")}`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${x0} ${y0} ${w} ${h}">` +
    `<image href="${href}" width="${W}" height="${H}"/>` +
    `<polygon points="${outline.map(([x, y]) => `${(x * W).toFixed(1)},${(y * H).toFixed(1)}`).join(" ")}" fill="none" stroke="#ff2d6f" stroke-width="${(Math.max(w, h) / 200).toFixed(2)}"/></svg>`;
  const img = await render(svg, { width: Math.round((w * size) / Math.max(w, h)) });
  const back = ([x, y]: [number, number]): [number, number] => [Math.min(1, Math.max(0, (x0 + x * w) / W)), Math.min(1, Math.max(0, (y0 + y * h) / H))];
  return { url: `data:image/png;base64,${Buffer.from(img.png).toString("base64")}`, local, back };
}

/** Turn a cut-out head clockwise by `deg` (and mirror it), trimmed to what's
 * left; its eyes and nose go with it. */
export async function turnHead(head: Head, deg: number, flip = false): Promise<Head> {
  const { width: w, height: h } = imageSize(new Uint8Array(Buffer.from(head.url.split(",")[1] ?? "", "base64")));
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), f = flip ? -1 : 1;
  // Mirror first, then turn, about the middle.
  const at = (x: number, y: number): [number, number] => [c * f * (x - w / 2) - s * (y - h / 2), s * f * (x - w / 2) + c * (y - h / 2)];
  const R = Math.ceil(Math.hypot(w, h) / 2) + 1;
  const draw = (x: number, y: number, bw: number, bh: number) =>
    `<svg xmlns="http://www.w3.org/2000/svg" width="${bw}" height="${bh}" viewBox="${x} ${y} ${bw} ${bh}">` +
    `<image href="${head.url}" width="${w}" height="${h}" transform="rotate(${deg}) scale(${f} 1) translate(${-w / 2} ${-h / 2})"/></svg>`;
  const full = await render(draw(-R, -R, 2 * R, 2 * R), { width: 2 * R, transparent: true });
  let [x0, y0, x1, y1] = [2 * R, 2 * R, 0, 0];
  for (let y = 0; y < full.height; y++) for (let x = 0; x < full.width; x++)
    if (full.pixels[(y * full.width + x) * 4 + 3]! > 12) { x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1); }
  if (x1 <= x0 || y1 <= y0) return head;
  const img = await render(draw(x0 - R, y0 - R, x1 - x0, y1 - y0), { width: x1 - x0, transparent: true });
  const map = ([fx, fy]: [number, number]): [number, number] => {
    const [x, y] = at(fx * w, fy * h);
    return [(x + R - x0) / (x1 - x0), (y + R - y0) / (y1 - y0)];
  };
  return { url: `data:image/png;base64,${Buffer.from(img.png).toString("base64")}`, aspect: (x1 - x0) / (y1 - y0), eyes: map(head.eyes), ...(head.nose ? { nose: map(head.nose) } : {}) };
}

/** How far a head leans, in degrees clockwise, from its two eyes (in pixels). */
export const lean = (left: [number, number], right: [number, number]) => (Math.atan2(right[1] - left[1], right[0] - left[0]) * 180) / Math.PI;
