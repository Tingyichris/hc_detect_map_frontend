import { describe, it, expect } from "vitest";
import { TrackGeometry, type Pt } from "../src/lib/trackGeometry";
import { simplifyPathForEditing } from "../src/lib/trackShape";

// The operator's clicked corners from the 結果.png regression. Under the old Catmull-Rom
// rendering these bulged 40-60 px outside the clicked box; the track is now the drawn lines.
const USER_CORNERS: Pt[] = [
  [85, 487],
  [88, 588],
  [70, 635],
  [65, 80],
  [610, 80],
];

/** Densify a polyline the way older map versions were saved (many generated points). */
function denseRect(step: number): Pt[] {
  const corners: Pt[] = [[100, 100], [500, 100], [500, 300], [100, 300]];
  const out: Pt[] = [];
  for (let i = 0; i < corners.length; i++) {
    const [a, b] = [corners[i], corners[(i + 1) % corners.length]];
    const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step);
    for (let k = 0; k < n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  }
  return out;
}

describe("the track is the drawn polyline", () => {
  it("every clicked corner lies exactly on the track", () => {
    const g = new TrackGeometry(USER_CORNERS, true);
    for (const corner of USER_CORNERS) {
      const p = g.pointAt(g.nearestS(corner));
      expect(Math.hypot(p[0] - corner[0], p[1] - corner[1])).toBeLessThan(1e-6);
    }
  });

  it("a straight run renders straight (no bulge between corners)", () => {
    const g = new TrackGeometry([[0, 0], [100, 0], [100, 50], [0, 50]], true);
    expect(g.lengthPx).toBeCloseTo(300, 9);
    const mid = g.pointAt(50 / 300);
    expect(mid[0]).toBeCloseTo(50, 9);
    expect(mid[1]).toBeCloseTo(0, 9);
  });
});

describe("simplifyPathForEditing — legacy dense paths become editable anchors", () => {
  it("short paths are returned unchanged", () => {
    expect(simplifyPathForEditing(USER_CORNERS, true)).toEqual(USER_CORNERS);
  });

  it("a densely sampled rectangle collapses back to its four corners", () => {
    const anchors = simplifyPathForEditing(denseRect(10), true);
    expect(anchors).toHaveLength(4);
    const corners = new Set(anchors.map((p) => `${Math.round(p[0])},${Math.round(p[1])}`));
    expect(corners).toEqual(new Set(["100,100", "500,100", "500,300", "100,300"]));
  });
});
