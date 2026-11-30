// Turn a legacy dense saved path back into a short list of editable anchors.
// Older map versions stored hundreds of generated points; the editor works on the few
// corners an operator actually clicked. Nothing here touches the contract: the anchors
// are saved as an ordinary `path_px`, which is the drawn straight-line track.

import type { Pt } from "./trackGeometry";

const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);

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
 * This is intentionally lossy: the editor owns a small set of anchors.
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
