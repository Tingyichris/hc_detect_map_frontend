// Mirror of server/map/geometry.py (the parts the UI needs): the track is the straight-line
// polyline through the clicked path, and s is normalised arc-length along it. Keep in sync
// with the server.

export type Pt = [number, number];

export const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export class TrackGeometry {
  fine: Pt[] = [];
  cum: number[] = [0];
  closed: boolean;

  constructor(path: Pt[], closed: boolean) {
    this.closed = closed;
    this.fine = [...path];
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
    // Parity fix (D-2c -> D-11). This used to wrap unconditionally, while the authoritative
    // server/src/hcdmap_server/map/geometry.py:85 does
    //     s = s % 1.0 if self.closed else max(0.0, min(1.0, s))
    // i.e. it CLAMPS on an open track. The divergence was real: on an open path, nearestS() of
    // the final point returns 1.0, wrapping sent pointAt(1.0) back to s=0 — so snap() dragged
    // a point at the end of the track to its start, and the save gate then rejected it as
    // "離軌道超過 8px". Matching the server here is convergence, not a new behaviour.
    const u = this.closed ? ((s % 1) + 1) % 1 : Math.max(0, Math.min(1, s));
    const target = u * this.lengthPx;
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

  // Editor helper: nearest normalised arc-length s in [0, 1) to an arbitrary pixel point.
  // Same "project onto the fine polyline" the server uses to turn view_span_px into [s_start, s_end].
  nearestS(p: Pt): number {
    if (this.fine.length < 2) return 0;
    let bestD = Infinity;
    let bestI = 1;
    let bestT = 0;
    for (let i = 1; i < this.fine.length; i++) {
      const [ax, ay] = this.fine[i - 1];
      const [bx, by] = this.fine[i];
      const abx = bx - ax;
      const aby = by - ay;
      const len2 = abx * abx + aby * aby || 1;
      let t = ((p[0] - ax) * abx + (p[1] - ay) * aby) / len2;
      t = Math.max(0, Math.min(1, t));
      const dx = p[0] - (ax + t * abx);
      const dy = p[1] - (ay + t * aby);
      const d = dx * dx + dy * dy;
      if (d < bestD) {
        bestD = d;
        bestI = i;
        bestT = t;
      }
    }
    const at = this.cum[bestI - 1] + bestT * (this.cum[bestI] - this.cum[bestI - 1]);
    return at / this.lengthPx;
  }

  // Editor helper: snap an arbitrary pixel to the track. Returns the nearest normalised
  // arc-length s and the on-path point pointAt(s) — so a stored pick is always exactly
  // on the fine polyline, never the raw click.
  snap(p: Pt): { s: number; pt: Pt } {
    const s = this.nearestS(p);
    return { s, pt: this.pointAt(s) };
  }

  // Mirror of geometry.py:116 forward_gap: normalised distance travelling forward along
  // the belt from sFrom to sTo (wraps when closed, matching (s_to - s_from) % 1.0).
  forwardGap(sFrom: number, sTo: number): number {
    const d = sTo - sFrom;
    return this.closed ? ((d % 1) + 1) % 1 : d;
  }
}
