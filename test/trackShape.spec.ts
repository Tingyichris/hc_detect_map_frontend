import { describe, it, expect } from "vitest";
import { TrackGeometry, type Pt } from "../src/lib/trackGeometry";
import { expandCorners, spacingRatio } from "../src/lib/trackShape";

// D-15. The regression that motivated this: an operator traced a conveyor outline on a real
// floor plan (結果.png). Uniform Catmull-Rom through those 5 sparse corners bulged 40-60 px
// outside the clicked box and produced a self-intersecting loop. These are the corners,
// recovered from that screenshot.
const USER_CORNERS: Pt[] = [
  [85, 487],
  [88, 588],
  [70, 635],
  [65, 80],
  [610, 80],
];

const bbox = (pts: Pt[]) => ({
  x0: Math.min(...pts.map((p) => p[0])),
  x1: Math.max(...pts.map((p) => p[0])),
  y0: Math.min(...pts.map((p) => p[1])),
  y1: Math.max(...pts.map((p) => p[1])),
});

/** Max distance from any rendered point to the nearest of the intended straight runs. */
function deviationFromPolyline(fine: Pt[], corners: Pt[], closed: boolean): number {
  const segs: [Pt, Pt][] = [];
  const last = closed ? corners.length : corners.length - 1;
  for (let i = 0; i < last; i++) segs.push([corners[i], corners[(i + 1) % corners.length]]);
  let worst = 0;
  for (const p of fine) {
    let best = Infinity;
    for (const [a, b] of segs) {
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const len2 = dx * dx + dy * dy || 1;
      let t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2;
      t = Math.max(0, Math.min(1, t));
      best = Math.min(best, Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy)));
    }
    worst = Math.min(worst, Infinity), (worst = Math.max(worst, best));
  }
  return worst;
}

describe("expandCorners — the 結果.png regression", () => {
  it("BASELINE: the raw corners really do overshoot (this is what the operator saw)", () => {
    const g = new TrackGeometry(USER_CORNERS, true);
    const box = bbox(USER_CORNERS);
    const curve = bbox(g.fine);
    // the curve escapes the clicked box on three sides
    expect(box.x0 - curve.x0).toBeGreaterThan(30);
    expect(box.y0 - curve.y0).toBeGreaterThan(50);
    expect(curve.y1 - box.y1).toBeGreaterThan(25);
    expect(spacingRatio(USER_CORNERS, true)).toBeGreaterThan(13);
  });

  it("expanded: the rendered curve stays inside the clicked box on every side", () => {
    const expanded = expandCorners(USER_CORNERS, true);
    const g = new TrackGeometry(expanded, true);
    const box = bbox(USER_CORNERS);
    const curve = bbox(g.fine);
    // rounded corners mean the curve may sit INSIDE the box, never outside it
    expect(curve.x0).toBeGreaterThanOrEqual(box.x0 - 0.5);
    expect(curve.x1).toBeLessThanOrEqual(box.x1 + 0.5);
    expect(curve.y0).toBeGreaterThanOrEqual(box.y0 - 0.5);
    expect(curve.y1).toBeLessThanOrEqual(box.y1 + 0.5);
  });

  it("expanded: spacing ratio drops, which is what kills the overshoot", () => {
    const expanded = expandCorners(USER_CORNERS, true);
    expect(spacingRatio(expanded, true)).toBeLessThan(spacingRatio(USER_CORNERS, true));
  });

  it("straight runs render straight: a plain rectangle stays on its edges", () => {
    const rect: Pt[] = [
      [200, 200],
      [1000, 200],
      [1000, 700],
      [200, 700],
    ];
    const g = new TrackGeometry(expandCorners(rect, true), true);
    // ignore the rounded corners; check the middle 60% of the top edge
    const top = g.fine.filter((p) => p[0] > 360 && p[0] < 840 && p[1] < 450);
    expect(top.length).toBeGreaterThan(5);
    const drift = Math.max(...top.map((p) => Math.abs(p[1] - 200)));
    expect(drift).toBeLessThan(1);
  });

  it("BASELINE for the same rectangle without expansion: the edge bows badly", () => {
    const rect: Pt[] = [
      [200, 200],
      [1000, 200],
      [1000, 700],
      [200, 700],
    ];
    const g = new TrackGeometry(rect, true);
    const top = g.fine.filter((p) => p[0] > 360 && p[0] < 840 && p[1] < 450);
    expect(Math.max(...top.map((p) => Math.abs(p[1] - 200)))).toBeGreaterThan(20);
  });

  it("never wanders far from the intended straight-line outline", () => {
    const expanded = expandCorners(USER_CORNERS, true);
    const g = new TrackGeometry(expanded, true);
    // only the deliberate corner fillets depart from the polyline, and they are bounded by
    // the corner radius (15% of the mean run, capped at 40% of each neighbouring run)
    expect(deviationFromPolyline(g.fine, USER_CORNERS, true)).toBeLessThan(60);
  });

  it("open tracks keep their endpoints exactly and do not round them", () => {
    const open: Pt[] = [
      [100, 100],
      [500, 100],
      [500, 400],
    ];
    const out = expandCorners(open, false);
    expect(out[0]).toEqual([100, 100]);
    expect(out[out.length - 1]).toEqual([500, 400]);
  });

  it("fewer than 3 corners is returned untouched (nothing to round)", () => {
    const two: Pt[] = [
      [0, 0],
      [10, 10],
    ];
    expect(expandCorners(two, true)).toEqual(two);
  });

  it("produces no duplicate/degenerate control points", () => {
    const expanded = expandCorners(USER_CORNERS, true);
    for (let i = 1; i < expanded.length; i++) {
      const d = Math.hypot(
        expanded[i][0] - expanded[i - 1][0],
        expanded[i][1] - expanded[i - 1][1],
      );
      expect(d).toBeGreaterThan(0.4);
    }
  });

  it("output is a plain path_px — still accepted by the geometry the server uses", () => {
    const expanded = expandCorners(USER_CORNERS, true);
    const g = new TrackGeometry(expanded, true);
    expect(g.lengthPx).toBeGreaterThan(0);
    // every s in [0,1) maps to a finite point
    for (let s = 0; s < 1; s += 0.05) {
      const [x, y] = g.pointAt(s);
      expect(Number.isFinite(x) && Number.isFinite(y)).toBe(true);
    }
  });
});
