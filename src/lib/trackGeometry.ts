// Mirror of server/map/geometry.py (the parts the UI needs): densify a clicked path into a
// fine polyline and map normalised arc-length s -> pixel. Keep in sync with the server.

export type Pt = [number, number];

function catmull(p0: Pt, p1: Pt, p2: Pt, p3: Pt, n: number): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const t = i / n;
    const t2 = t * t;
    const t3 = t2 * t;
    out.push([
      0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
      0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
    ]);
  }
  return out;
}

export class TrackGeometry {
  fine: Pt[] = [];
  cum: number[] = [0];

  constructor(path: Pt[], closed: boolean, samplesPerSeg = 24) {
    const pts = path;
    if (pts.length < 3) {
      this.fine = [...pts];
    } else {
      const n = pts.length;
      const last = closed ? n : n - 1;
      for (let i = 0; i < last; i++) {
        const p0 = closed ? pts[(i - 1 + n) % n] : pts[Math.max(i - 1, 0)];
        const p1 = pts[i % n];
        const p2 = closed ? pts[(i + 1) % n] : pts[Math.min(i + 1, n - 1)];
        const p3 = closed ? pts[(i + 2) % n] : pts[Math.min(i + 2, n - 1)];
        this.fine.push(...catmull(p0, p1, p2, p3, samplesPerSeg));
      }
      if (!closed) this.fine.push(pts[pts.length - 1]);
    }
    if (closed && this.fine.length) this.fine.push(this.fine[0]);
    for (let i = 1; i < this.fine.length; i++) {
      const [x0, y0] = this.fine[i - 1];
      const [x1, y1] = this.fine[i];
      this.cum.push(this.cum[i - 1] + Math.hypot(x1 - x0, y1 - y0));
    }
  }

  get lengthPx(): number {
    return this.cum[this.cum.length - 1] || 1;
  }

  pointAt(s: number): Pt {
    const target = (((s % 1) + 1) % 1) * this.lengthPx;
    let lo = 0;
    let hi = this.cum.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.cum[mid] < target) lo = mid + 1;
      else hi = mid;
    }
    const i = Math.max(1, lo);
    const seg = this.cum[i] - this.cum[i - 1] || 1;
    const f = (target - this.cum[i - 1]) / seg;
    const [x0, y0] = this.fine[i - 1];
    const [x1, y1] = this.fine[i];
    return [x0 + f * (x1 - x0), y0 + f * (y1 - y0)];
  }
}
