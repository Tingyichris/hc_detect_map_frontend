// Coordinate conversion, hit testing, track snapping and camera-span geometry for the editor.
import { TrackGeometry, type Pt } from "@/lib/trackGeometry";
import type { EditorState } from "./editorState";
import { MAX_SCALE, MIN_SCALE, dist, type Cam, type CameraAnchorS } from "./editorTypes";

// The map fills the available width while preserving its original aspect ratio. If that makes
// it taller than the work area, the stage scrolls vertically instead of stretching or cropping.
function clientToWorldViewport(c: HTMLCanvasElement, clientX: number, clientY: number, width: number, height: number) {
  const r = c.getBoundingClientRect();
  const sx = width / r.width;
  const sy = height / r.height;
  return { x: (clientX - r.left) * sx, y: (clientY - r.top) * sy, sx, sy };
}

function projOnSeg(p: Pt, a: Pt, b: Pt): { d: number; at: Pt } {
  const abx = b[0] - a[0];
  const aby = b[1] - a[1];
  const len2 = abx * abx + aby * aby || 1;
  let t = ((p[0] - a[0]) * abx + (p[1] - a[1]) * aby) / len2;
  t = Math.max(0, Math.min(1, t));
  return { d: dist(p, [a[0] + t * abx, a[1] + t * aby]), at: [a[0] + t * abx, a[1] + t * aby] };
}

export function hitEnd(arr: Pt[] | undefined, p: Pt, r: number): number | null {
  if (!arr) return null;
  for (let i = 0; i < arr.length; i++) if (dist(arr[i], p) <= r) return i;
  return null;
}

export function useTrackOps(s: EditorState) {
  const { path, cameras, closed, renderPath, mapRef, view } = s;

  const geometry = () => new TrackGeometry(renderPath.value, closed.value, 24, true);

  function canvasEl(): HTMLCanvasElement | null {
    return (mapRef.value?.canvas as HTMLCanvasElement | undefined) ?? null;
  }
  // client px -> world (image) px, plus k = one screen pixel expressed in world units
  function toWorld(ev: MouseEvent): { p: Pt; k: number } | null {
    const c = canvasEl();
    if (!c) return null;
    const p = clientToWorldViewport(c, ev.clientX, ev.clientY, s.floorplanWidth.value, s.floorplanHeight.value);
    return { p: [(p.x - view.ox) / view.scale, (p.y - view.oy) / view.scale], k: p.sx / view.scale };
  }
  function toBacking(ev: MouseEvent): { x: number; y: number; sx: number; sy: number } | null {
    const c = canvasEl();
    if (!c) return null;
    return clientToWorldViewport(c, ev.clientX, ev.clientY, s.floorplanWidth.value, s.floorplanHeight.value);
  }

  function hitVertex(p: Pt, r: number): number | null {
    let best = -1;
    let bestD = r;
    path.value.forEach((v, i) => {
      const d = dist(v, p);
      if (d <= bestD) ((bestD = d), (best = i));
    });
    return best >= 0 ? best : null;
  }
  function hitCamera(p: Pt, r: number): string | null {
    let best: string | null = null;
    let bestD = r;
    for (const c of cameras.value) {
      const d = dist(c.marker_px, p);
      if (d <= bestD) ((bestD = d), (best = c.id));
    }
    return best;
  }
  function hitSegment(p: Pt, r: number): { index: number; at: Pt } | null {
    const n = path.value.length;
    if (n < 2) return null;
    const segs = closed.value ? n : n - 1;
    let best: { index: number; at: Pt } | null = null;
    let bestD = r;
    for (let i = 0; i < segs; i++) {
      const { d, at } = projOnSeg(p, path.value[i], path.value[(i + 1) % n]);
      if (d <= bestD) ((bestD = d), (best = { index: i + 1, at }));
    }
    return best;
  }
  function nextCamId(): string {
    const used = new Set(cameras.value.map((c) => c.id));
    for (let n = 1; ; n++) if (!used.has(`cam-${n}`)) return `cam-${n}`;
  }
  // snap a click to the track; null if farther than tolWorld (world px) from the polyline
  function trackSnap(p: Pt, tolWorld: number): { s: number; pt: Pt } | null {
    if (renderPath.value.length < 2) return null;
    const r = geometry().snap(p);
    return dist(r.pt, p) <= tolWorld ? r : null;
  }
  // nearest on-track point, no tolerance — used while dragging a span endpoint along the track
  function slideOnTrack(p: Pt): Pt | null {
    if (renderPath.value.length < 2) return null;
    return geometry().snap(p).pt;
  }

  function captureCameraAnchors(): CameraAnchorS[] {
    if (renderPath.value.length < 2) return [];
    const g = geometry();
    return cameras.value.map((cam) => ({
      cam,
      span: cam.view_span_px?.map((p) => g.nearestS(p)),
      count: cam.counting_point_px ? g.nearestS(cam.counting_point_px) : undefined,
      zone: cam.pickup_zone_px?.map((p) => g.nearestS(p)),
    }));
  }
  function restoreCameraAnchors(anchors: CameraAnchorS[]) {
    if (!anchors.length || renderPath.value.length < 2) return;
    const g = geometry();
    for (const a of anchors) {
      if (a.span) a.cam.view_span_px = a.span.map((v) => g.pointAt(v));
      if (a.count !== undefined) a.cam.counting_point_px = g.pointAt(a.count);
      if (a.zone) a.cam.pickup_zone_px = a.zone.map((v) => g.pointAt(v));
    }
  }
  function setPathKeepingCameraAnchors(next: Pt[]) {
    const anchors = captureCameraAnchors();
    path.value = next;
    restoreCameraAnchors(anchors);
    syncSpansBetweenCameras();
  }
  // project a click onto the camera's forward span arc s0 -> s1 (clamped to the arc ends)
  function pointInSpan(cam: Cam, p: Pt): Pt | null {
    const sp = cam.view_span_px;
    if (sp?.length !== 2 || renderPath.value.length < 2) return null;
    const g = geometry();
    const s0 = g.nearestS(sp[0]);
    const arcLen = g.forwardGap(s0, g.nearestS(sp[1]));
    let off = g.forwardGap(s0, g.nearestS(p)); // forward distance from upstream edge
    if (off > arcLen) off = off - arcLen < 1 - off ? arcLen : 0; // outside -> nearest edge
    return g.pointAt(s0 + off);
  }
  // A view is the track segment bounded by two adjacent cameras. Camera markers are projected
  // onto the track, ordered by travel direction, then each camera owns the segment up to the
  // next camera. This keeps the editor and fusion segment model identical and removes arbitrary
  // hand-drawn field-of-view endpoints.
  function syncSpansBetweenCameras() {
    if (renderPath.value.length < 2 || cameras.value.length < 2) return;
    const g = geometry();
    const ordered = cameras.value
      .map((cam) => ({ cam, s: g.nearestS(cam.marker_px) }))
      .sort((a, b) => a.s - b.s);
    for (let i = 0; i < ordered.length; i++) {
      const current = ordered[i];
      const next = ordered[(i + 1) % ordered.length];
      const start = g.pointAt(current.s);
      const end = g.pointAt(next.s);
      current.cam.marker_px = start;
      current.cam.view_span_px = [start, end];
      current.cam.counting_point_px = start;
      current.cam.span_auto = false;
    }
  }

  function onWheel(ev: WheelEvent) {
    const cb = toBacking(ev);
    if (!cb) return;
    const wx = (cb.x - view.ox) / view.scale;
    const wy = (cb.y - view.oy) / view.scale;
    const ns = Math.min(MAX_SCALE, Math.max(MIN_SCALE, view.scale * (ev.deltaY < 0 ? 1.15 : 1 / 1.15)));
    view.ox = cb.x - wx * ns;
    view.oy = cb.y - wy * ns;
    view.scale = ns;
  }
  function resetView() {
    view.scale = 1;
    view.ox = 0;
    view.oy = 0;
  }

  return {
    toWorld, toBacking, hitVertex, hitCamera, hitSegment, nextCamId, trackSnap, slideOnTrack,
    captureCameraAnchors, restoreCameraAnchors, setPathKeepingCameraAnchors, pointInSpan,
    syncSpansBetweenCameras, onWheel, resetView,
  };
}

export type TrackOps = ReturnType<typeof useTrackOps>;
