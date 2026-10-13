// Turn the corners an operator clicks into a control-point list whose Catmull-Rom rendering
// IS the intended "straight runs + rounded corners" conveyor shape.
//
// Why this exists (D-15). `track.path_px` is rendered by densify() — uniform Catmull-Rom —
// in BOTH trackGeometry.ts and server/map/geometry.py. Uniform Catmull-Rom overshoots badly
// when consecutive control-point spacings are unequal, and always overshoots at a sharp
// corner. A real floor-plan trace has both: an operator clicking a conveyor outline produced
// spacings 13.2x apart and a curve that bulged 40-60 px outside the clicked box, with a
// self-intersecting loop.
//
// The fix is NOT a different spline (measured: centripetal only removes the loop, still
// overshoots 43/57 px) and NOT "click more points" (measured: no improvement past 3 collinear
// points). The fix is to stop asking a smooth spline to pass through sparse sharp corners:
// expand each corner into a short arc and sample the straights, so the spline has nothing
// left to overshoot.
//
// Nothing here touches the contract. The output is an ordinary `path_px`; the server is
// unaware this happened.

import type { Pt } from "./trackGeometry";

const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export type ExpandOpts = {
  /** Corner radius in image px. Default: 15% of the mean segment length, per-corner capped. */
  radius?: number;
  /**
   * Spacing of samples along the straight runs. Default 0.5x the radius, chosen to match the
   * spacing the corner fillet produces (a quarter-turn fillet of radius r is sampled in 4
   * steps, i.e. about 0.39r apart). Matching them keeps the max/min spacing ratio low, which
   * is the other half of the uniform-Catmull-Rom overshoot problem.
   */
  step?: number;
};

/** Segment lengths around the shape (wrapping when closed). */
function segLengths(corners: Pt[], closed: boolean): number[] {
  const out: number[] = [];
  const last = closed ? corners.length : corners.length - 1;
  for (let i = 0; i < last; i++) out.push(dist(corners[i], corners[(i + 1) % corners.length]));
  return out;
}

/**
 * Expand clicked corners into Catmull-Rom control points.
 *
 * Straight runs are sampled at roughly even spacing (which also keeps the spacing ratio low —
 * the other half of the overshoot problem) and every interior corner becomes a 3-point
 * quadratic-Bezier fillet. For an open path the two endpoints are endpoints, not corners, so
 * they are never rounded.
 */
export function expandCorners(corners: Pt[], closed: boolean, opts: ExpandOpts = {}): Pt[] {
  if (corners.length < 3) return corners.map((p) => [p[0], p[1]] as Pt);

  const lens = segLengths(corners, closed).filter((l) => l > 0);
  const mean = lens.length ? lens.reduce((a, b) => a + b, 0) / lens.length : 0;
  const baseR = opts.radius ?? Math.max(1, mean * 0.15);

  const m = corners.length;
  const pts: Pt[] = [];
  const push = (p: Pt) => {
    if (!pts.length || dist(p, pts[pts.length - 1]) > 0.5) pts.push(p);
  };

  for (let i = 0; i < m; i++) {
    const isEnd = !closed && (i === 0 || i === m - 1);
    const p1 = corners[i];

    if (isEnd) {
      // endpoint of an open track: keep it exactly, only sample the run that follows
      push([p1[0], p1[1]]);
      if (i === 0) sampleTo(pts, p1, corners[1], opts.step ?? baseR * 0.5, baseR);
      continue;
    }

    const p0 = corners[(i - 1 + m) % m];
    const p2 = corners[(i + 1) % m];
    const l0 = dist(p0, p1) || 1;
    const l1 = dist(p1, p2) || 1;
    // never eat more than 40% of either neighbouring run, so short runs stay visible
    const r = Math.min(baseR, l0 * 0.4, l1 * 0.4);
    const u0: Pt = [(p1[0] - p0[0]) / l0, (p1[1] - p0[1]) / l0];
    const u1: Pt = [(p2[0] - p1[0]) / l1, (p2[1] - p1[1]) / l1];
    const a: Pt = [p1[0] - u0[0] * r, p1[1] - u0[1] * r]; // fillet start
    const b: Pt = [p1[0] + u1[0] * r, p1[1] + u1[1] * r]; // fillet end

    if (pts.length) sampleTo(pts, pts[pts.length - 1], a, opts.step ?? baseR * 0.5, baseR);
    push(a);
    for (const t of [0.25, 0.5, 0.75]) {
      const w0 = (1 - t) * (1 - t);
      const w1 = 2 * (1 - t) * t;
      const w2 = t * t;
      push([w0 * a[0] + w1 * p1[0] + w2 * b[0], w0 * a[1] + w1 * p1[1] + w2 * b[1]]);
    }
    push(b);
  }

  // close the final run back to the first control point
  if (closed && pts.length > 1) {
    sampleTo(pts, pts[pts.length - 1], pts[0], opts.step ?? baseR * 0.5, baseR);
    if (pts.length > 1 && dist(pts[0], pts[pts.length - 1]) < 0.5) pts.pop();
  }
  return pts.map((p) => [round1(p[0]), round1(p[1])] as Pt);
}

/** Push evenly spaced interior samples along the straight run from `from` to `to` (exclusive). */
function sampleTo(pts: Pt[], from: Pt, to: Pt, step: number, _r: number): void {
  const L = dist(from, to);
  const n = Math.floor(L / Math.max(step, 1));
  for (let k = 1; k <= n; k++) {
    const t = k / (n + 1);
    const p: Pt = [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t];
    if (dist(p, pts[pts.length - 1]) > 0.5) pts.push(p);
  }
}

const round1 = (v: number) => Math.round(v * 10) / 10;

/** Largest gap between consecutive control points divided by the smallest — the overshoot
 *  driver for uniform Catmull-Rom. Exposed so tests can assert the expansion tames it. */
export function spacingRatio(pts: Pt[], closed: boolean): number {
  const l = segLengths(pts, closed).filter((x) => x > 1e-6);
  return l.length ? Math.max(...l) / Math.min(...l) : 1;
}

function pointSegDistance(p: Pt, a: Pt, b: Pt): number {
  const abx = b[0] - a[0];
  const aby = b[1] - a[1];
  const len2 = abx * abx + aby * aby || 1;
  let t = ((p[0] - a[0]) * abx + (p[1] - a[1]) * aby) / len2;
  t = Math.max(0, Math.min(1, t));
  return dist(p, [a[0] + abx * t, a[1] + aby * t]);
}

function rdp(points: Pt[], tolerance: number): Pt[] {
  if (points.length <= 2) return points.map((p) => [p[0], p[1]] as Pt);
  let best = 0;
  let bestD = -1;
  const first = points[0];
  const last = points[points.length - 1];
  for (let i = 1; i < points.length - 1; i++) {
    const d = pointSegDistance(points[i], first, last);
    if (d > bestD) {
      bestD = d;
      best = i;
    }
  }
  if (bestD <= tolerance) return [[first[0], first[1]] as Pt, [last[0], last[1]] as Pt];
  const left = rdp(points.slice(0, best + 1), tolerance);
  const right = rdp(points.slice(best), tolerance);
  return [...left.slice(0, -1), ...right];
}

/**
 * Convert legacy saved/generated paths back into a manageable authoring path.
 * This is intentionally lossy: the editor owns a small set of anchors, while
 * expandCorners() regenerates dense schema points at render/save time.
 */
export function simplifyPathForEditing(points: Pt[], closed: boolean, tolerance = 12): Pt[] {
  if (points.length <= 24) return points.map((p) => [p[0], p[1]] as Pt);
  if (!closed) return rdp(points, tolerance);

  // For closed loops, cut at a stable extreme so RDP can see a line instead of a ring.
  let start = 0;
  for (let i = 1; i < points.length; i++) {
    if (points[i][0] < points[start][0] || (points[i][0] === points[start][0] && points[i][1] < points[start][1])) {
      start = i;
    }
  }
  const ring = [...points.slice(start), ...points.slice(0, start), points[start]];
  const out = rdp(ring, tolerance);
  if (out.length > 1 && dist(out[0], out[out.length - 1]) < 0.5) out.pop();
  return out;
}
