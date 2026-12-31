// Photos as the person sees them. A phone stores a JPEG as the sensor saw it,
// with a tag that says how to turn it; models and browsers apply the tag, and
// resvg doesn't. So every photo is turned upright (and made a sensible size)
// once, here, and the reader and the scissors both work from those bytes.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import jpeg from "jpeg-js";
import { render } from "../paper/raster.ts";
import { imageSize } from "./faces.ts";
import { photoPath } from "./people.ts";

/** The EXIF orientation of a JPEG, 1 to 8 (1: as stored). */
export function orientation(b: Uint8Array): number {
  if (b[0] !== 0xff || b[1] !== 0xd8) return 1;
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let i = 2;
  while (i + 4 < b.length && b[i] === 0xff) {
    const marker = b[i + 1]!, len = v.getUint16(i + 2);
    if (marker === 0xda) return 1;
    if (marker === 0xe1 && i + 18 < b.length && String.fromCharCode(...b.slice(i + 4, i + 8)) === "Exif") {
      const t = i + 10, end = Math.min(b.length, i + 2 + len);
      const le = b[t] === 0x49;
      const ifd = t + v.getUint32(t + 4, le);
      if (ifd + 2 > end) return 1;
      const n = v.getUint16(ifd, le);
      for (let k = 0; k < n; k++) {
        const at = ifd + 2 + k * 12;
        if (at + 12 > end) return 1;
        if (v.getUint16(at, le) === 0x0112) {
          const o = v.getUint16(at + 8, le);
          return o >= 1 && o <= 8 ? o : 1;
        }
      }
    }
    i += 2 + len;
  }
  return 1;
}

export type Photo = { bytes: Uint8Array; mime: string };

/** The photo turned upright, its longest side at most `max` pixels. */
export async function upright(bytes: Uint8Array, mime: string, max = 1600): Promise<Photo> {
  let W: number, H: number;
  try {
    ({ width: W, height: H } = imageSize(bytes));
  } catch {
    return { bytes, mime };
  }
  const o = orientation(bytes);
  if (o === 1 && Math.max(W, H) <= max) return { bytes, mime };
  const m = [[1, 0, 0, 1, 0, 0], [-1, 0, 0, 1, W, 0], [-1, 0, 0, -1, W, H], [1, 0, 0, -1, 0, H], [0, 1, 1, 0, 0, 0], [0, 1, -1, 0, H, 0], [0, -1, -1, 0, H, W], [0, -1, 1, 0, 0, W]][o - 1]!;
  const [w, h] = o > 4 ? [H, W] : [W, H];
  const k = Math.min(1, max / Math.max(w, h));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">` +
    `<image href="data:${mime};base64,${Buffer.from(bytes).toString("base64")}" width="${W}" height="${H}" transform="matrix(${m.join(" ")})"/></svg>`;
  const img = await render(svg, { width: Math.round(w * k) });
  return { bytes: new Uint8Array(jpeg.encode({ data: Buffer.from(img.pixels), width: img.width, height: img.height }, 88).data), mime: "image/jpeg" };
}

export async function loadPhoto(filesRoot: string, path: string, max?: number): Promise<Photo> {
  const bytes = new Uint8Array(readFileSync(photoPath(filesRoot, path)));
  const mime = bytes[0] === 0x89 ? "image/png" : /\.webp$/i.test(path) ? "image/webp" : "image/jpeg";
  return upright(bytes, mime, max);
}

export const dataUrl = (p: Photo) => `data:${p.mime};base64,${Buffer.from(p.bytes).toString("base64")}`;

/** The pictures the person has attached in this chat, oldest first. */
export function uploads(filesRoot: string | undefined): string[] {
  const dir = filesRoot ? join(filesRoot, "uploads") : "";
  if (!dir || !existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => /\.(jpe?g|png|webp)$/i.test(f))
    .map((f) => ({ f, at: statSync(join(dir, f)).mtimeMs })).sort((a, b) => a.at - b.at).map((x) => `uploads/${x.f}`);
}
