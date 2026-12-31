// Helpers for hand-authoring assets. They return plain path strings, the same
// form a model writes, so starter assets and generated ones are one format.
type Pt = [number, number];
const f = (n: number) => Number(n.toFixed(1));

/** A closed polygon through the points. */
export const poly = (...pts: Pt[]) => `M${pts.map(([x, y]) => `${f(x)},${f(y)}`).join(" L")} Z`;

/** A circle as two arcs. */
export const circle = (cx: number, cy: number, r: number) =>
  `M${f(cx - r)},${f(cy)} A${f(r)},${f(r)} 0 1,0 ${f(cx + r)},${f(cy)} A${f(r)},${f(r)} 0 1,0 ${f(cx - r)},${f(cy)} Z`;

/** An ellipse as two arcs. */
export const ellipse = (cx: number, cy: number, rx: number, ry: number) =>
  `M${f(cx - rx)},${f(cy)} A${f(rx)},${f(ry)} 0 1,0 ${f(cx + rx)},${f(cy)} A${f(rx)},${f(ry)} 0 1,0 ${f(cx - rx)},${f(cy)} Z`;

/** A smooth closed blob through the points (Catmull-Rom as cubic Béziers). */
export const blob = (...pts: Pt[]) => {
  const n = pts.length;
  const at = (i: number) => pts[(i + n) % n]!;
  let d = `M${f(pts[0]![0])},${f(pts[0]![1])}`;
  for (let i = 0; i < n; i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const c1: Pt = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2: Pt = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${f(c1[0])},${f(c1[1])} ${f(c2[0])},${f(c2[1])} ${f(p2[0])},${f(p2[1])}`;
  }
  return `${d} Z`;
};

/** A thick tapered band along a polyline, as a closed shape (paper has no strokes). */
export const band = (pts: Pt[], w0: number, w1 = w0) => {
  const left: Pt[] = [], right: Pt[] = [];
  pts.forEach((p, i) => {
    const a = pts[Math.max(0, i - 1)]!, b = pts[Math.min(pts.length - 1, i + 1)]!;
    const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1;
    const w = (w0 + (w1 - w0) * (i / Math.max(1, pts.length - 1))) / 2;
    left.push([p[0] - (dy / len) * w, p[1] + (dx / len) * w]);
    right.push([p[0] + (dy / len) * w, p[1] - (dx / len) * w]);
  });
  return poly(...left, ...right.reverse());
};
