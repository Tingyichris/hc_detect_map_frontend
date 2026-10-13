// Editor coverage model: turn per-camera view_span_px into forward arcs on the track and
// count how many contain a given normalised arc-length s. Shared by MapCanvas (overlay)
// and MapEditorView (stats + save warnings) so the two never drift. Pure; builds on
// TrackGeometry.forwardGap (the mirror of geometry.py forward_gap).

import type { TrackGeometry, Pt } from "./trackGeometry";

export type SpanCam = {
  id: string;
  role?: string;
  table_id?: string;
  view_span_px?: Pt[];
  pickup_zone_px?: Pt[];
};

export type SpanArc = { id: string; s0: number; len: number };

// forward arc s0 -> s1 for every camera that has a full 2-point span
export function buildArcs(g: TrackGeometry, cams: SpanCam[]): SpanArc[] {
  const out: SpanArc[] = [];
  for (const c of cams) {
    const sp = c.view_span_px;
    if (!sp || sp.length !== 2) continue;
    const s0 = g.nearestS(sp[0]);
    out.push({ id: c.id, s0, len: g.forwardGap(s0, g.nearestS(sp[1])) });
  }
  return out;
}

// number of arcs whose forward span contains s (green n>=2 / yellow n==1 / red n==0)
export function coverAt(g: TrackGeometry, arcs: SpanArc[], s: number): number {
  let n = 0;
  for (const a of arcs) if (g.forwardGap(a.s0, s) <= a.len) n++;
  return n;
}

// true if the camera's pickup zone (or, absent one, its span) is covered by no OTHER camera
export function onlySelfCovered(g: TrackGeometry, arcs: SpanArc[], cam: SpanCam): boolean {
  const zone = cam.pickup_zone_px?.length === 2 ? cam.pickup_zone_px : cam.view_span_px;
  if (!zone || zone.length !== 2) return false;
  const z0 = g.nearestS(zone[0]);
  const zlen = g.forwardGap(z0, g.nearestS(zone[1]));
  const others = arcs.filter((a) => a.id !== cam.id);
  if (!others.length) return true;
  for (let k = 0; k <= 24; k++) {
    const s = z0 + (zlen * k) / 24;
    if (others.some((a) => g.forwardGap(a.s0, s) <= a.len)) return false;
  }
  return true;
}
