import { describe, it, expect } from "vitest";
import { TrackGeometry, type Pt } from "../src/lib/trackGeometry";
import parity from "./fixtures/geometry-parity.json";

// WI-1 (see frontend/docs/plans/map-editor.md + decisions.md D-2/D-2b/D-2c).
// Lives outside tsconfig `include`, so it never enters `npm run typecheck` / `vue-tsc -b`.

const FIX_PATH = parity.path_px.map((p) => [p[0], p[1]] as Pt);
const FIX_CLOSED = parity.closed;

function distToPolyline(g: TrackGeometry, p: Pt): number {
  let best = Infinity;
  for (let i = 1; i < g.fine.length; i++) {
    const [ax, ay] = g.fine[i - 1];
    const [bx, by] = g.fine[i];
    const abx = bx - ax;
    const aby = by - ay;
    const len2 = abx * abx + aby * aby || 1;
    let t = ((p[0] - ax) * abx + (p[1] - ay) * aby) / len2;
    t = Math.max(0, Math.min(1, t));
    best = Math.min(best, Math.hypot(p[0] - (ax + t * abx), p[1] - (ay + t * aby)));
  }
  return best;
}

describe("TrackGeometry.snap — round-trip / inverse (D-2b a)", () => {
  const g = new TrackGeometry(FIX_PATH, FIX_CLOSED);
  for (let k = 0; k < 20; k++) {
    const s0 = k * 0.05; // 0, .05, ... , .95  — s in [0,1) only (D-2c)
    it(`s0=${s0.toFixed(2)} recovers through pointAt -> snap`, () => {
      const p = g.pointAt(s0);
      const r = g.snap(p);
      expect(Math.abs(r.s - s0)).toBeLessThan(1e-9);
      expect(Math.hypot(r.pt[0] - p[0], r.pt[1] - p[1])).toBeLessThan(1e-6);
    });
  }
});

describe("TrackGeometry.snap — off-path projection (D-2b b)", () => {
  const g = new TrackGeometry(FIX_PATH, FIX_CLOSED);
  for (const { px } of parity.project) {
    const p: Pt = [px[0], px[1]];
    it(`px=[${px}] snaps onto the polyline`, () => {
      const r = g.snap(p);
      expect(r.s).toBe(g.nearestS(p)); // snap must not reimplement projection
      expect(distToPolyline(g, r.pt)).toBeLessThan(1e-6);
    });
  }
});

describe("TrackGeometry — cross-language parity vs geometry.py (D-2b c)", () => {
  const g = new TrackGeometry(FIX_PATH, FIX_CLOSED);
  it(`fixture is the golden from ${parity._generated_by.split("  ")[0]}`, () => {
    expect(parity.point_at.length).toBeGreaterThan(0);
  });
  for (const { s, pt } of parity.point_at) {
    it(`pointAt(${s}) matches server within 1e-6`, () => {
      const q = g.pointAt(s);
      expect(Math.hypot(q[0] - pt[0], q[1] - pt[1])).toBeLessThan(1e-6);
    });
  }
  for (const { px, s } of parity.project) {
    it(`project([${px}]) matches server within 1e-6`, () => {
      expect(Math.abs(g.nearestS([px[0], px[1]]) - s)).toBeLessThan(1e-6);
    });
  }
});

describe("TrackGeometry — open-path parity vs geometry.py (WI-2 uses non-closed tracks)", () => {
  const open = parity.open;
  const go = new TrackGeometry(
    open.path_px.map((p) => [p[0], p[1]] as Pt),
    open.closed,
  );
  it("stores closed=false and does not append a wrap segment", () => {
    expect(go.closed).toBe(false);
    expect(go.fine[0]).not.toEqual(go.fine[go.fine.length - 1]);
  });
  for (const { s, pt } of open.point_at) {
    it(`pointAt(${s}) matches server within 1e-6`, () => {
      const q = go.pointAt(s);
      expect(Math.hypot(q[0] - pt[0], q[1] - pt[1])).toBeLessThan(1e-6);
    });
  }
  for (const { px, s } of open.project) {
    it(`project([${px}]) matches server within 1e-6`, () => {
      expect(Math.abs(go.nearestS([px[0], px[1]]) - s)).toBeLessThan(1e-6);
    });
  }
});

// D-11 (was D-2c): pointAt() must CLAMP on an open track, not wrap — mirroring
// geometry.py:85 `s = s % 1.0 if self.closed else max(0.0, min(1.0, s))`.
// Regression: wrapping made snap() of the final point of an open path jump to the start,
// which made the WI-8 save gate reject a legitimate map ("離軌道超過 8px").
describe("TrackGeometry.pointAt — open track clamps, closed track wraps (D-11)", () => {
  const open: Pt[] = [
    [100, 100],
    [300, 120],
    [520, 140],
    [760, 160],
    [980, 180],
  ];

  it("open: s=1 stays at the far end and does not wrap to the start", () => {
    const g = new TrackGeometry(open, false);
    const end = g.pointAt(1);
    const start = g.pointAt(0);
    expect(Math.hypot(end[0] - start[0], end[1] - start[1])).toBeGreaterThan(500);
    expect(end[0]).toBeCloseTo(open[open.length - 1][0], 6);
  });

  it("open: the last control point snaps to itself, not to the first", () => {
    const g = new TrackGeometry(open, false);
    const last = open[open.length - 1];
    const { pt } = g.snap(last);
    expect(Math.hypot(pt[0] - last[0], pt[1] - last[1])).toBeLessThan(1);
  });

  it("open: out-of-range s clamps at both ends", () => {
    const g = new TrackGeometry(open, false);
    expect(g.pointAt(-0.5)).toEqual(g.pointAt(0));
    expect(g.pointAt(1.5)).toEqual(g.pointAt(1));
  });

  it("closed: wrapping is preserved", () => {
    const g = new TrackGeometry(
      [
        [0, 0],
        [100, 0],
        [100, 100],
        [0, 100],
      ],
      true,
    );
    const a = g.pointAt(1.25);
    const b = g.pointAt(0.25);
    expect(a[0]).toBeCloseTo(b[0], 9);
    expect(a[1]).toBeCloseTo(b[1], 9);
  });
});
