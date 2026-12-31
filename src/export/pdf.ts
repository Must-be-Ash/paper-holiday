// A minimal PDF writer: each page is one full-bleed image. Images are JPEG
// (from a browser canvas) or Flate-compressed RGB (from resvg in the agent).
export type PdfImage =
  | { kind: "jpeg"; bytes: Uint8Array; width: number; height: number }
  | { kind: "flate"; bytes: Uint8Array; width: number; height: number };

const enc = new TextEncoder();

/** Build a PDF of full-page images, each page `pageW`×`pageH` points. */
export function buildPdf(pages: PdfImage[], pageW: number, pageH: number, title = "Paper Holiday"): Uint8Array {
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let length = 0;
  const push = (data: Uint8Array | string) => {
    const bytes = typeof data === "string" ? enc.encode(data) : data;
    chunks.push(bytes);
    length += bytes.length;
  };
  const obj = (n: number, body: () => void) => {
    offsets[n] = length;
    push(`${n} 0 obj\n`);
    body();
    push("\nendobj\n");
  };
  push("%PDF-1.4\n%âãÏÓ\n");
  // 1 catalog, 2 pages, 3 info; then per page: page, contents, image.
  const first = 4;
  const kids = pages.map((_, i) => `${first + i * 3} 0 R`).join(" ");
  obj(1, () => push("<< /Type /Catalog /Pages 2 0 R >>"));
  obj(2, () => push(`<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`));
  obj(3, () => push(`<< /Title (${title.replace(/[()\\]/g, "")}) /Producer (Paper Holiday) >>`));
  pages.forEach((img, i) => {
    const [page, contents, image] = [first + i * 3, first + i * 3 + 1, first + i * 3 + 2];
    const draw = `q ${pageW} 0 0 ${pageH} 0 0 cm /Im0 Do Q`;
    obj(page, () => push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /XObject << /Im0 ${image} 0 R >> >> /Contents ${contents} 0 R >>`));
    obj(contents, () => push(`<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`));
    obj(image, () => {
      const filter = img.kind === "jpeg" ? "/DCTDecode" : "/FlateDecode";
      push(`<< /Type /XObject /Subtype /Image /Width ${img.width} /Height ${img.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter ${filter} /Length ${img.bytes.length} >>\nstream\n`);
      push(img.bytes);
      push("\nendstream");
    });
  });
  const xref = length;
  const count = first + pages.length * 3;
  push(`xref\n0 ${count}\n0000000000 65535 f \n`);
  for (let n = 1; n < count; n++) push(`${String(offsets[n]).padStart(10, "0")} 00000 n \n`);
  push(`trailer\n<< /Size ${count} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  const out = new Uint8Array(length);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

/** RGBA pixels → RGB bytes, for a Flate image. */
export function rgbaToRgb(rgba: Uint8Array | Uint8ClampedArray) {
  const rgb = new Uint8Array((rgba.length / 4) * 3);
  for (let i = 0, j = 0; i < rgba.length; i += 4, j += 3) {
    rgb[j] = rgba[i]!;
    rgb[j + 1] = rgba[i + 1]!;
    rgb[j + 2] = rgba[i + 2]!;
  }
  return rgb;
}

/** A 5×7 card with ⅛ in bleed: 5.25 × 7.25 in, in points. */
export const CARD_PAGE = { width: 5.25 * 72, height: 7.25 * 72 } as const;
