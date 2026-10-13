<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref, watch } from "vue";
import MapCanvas from "@/components/MapCanvas.vue";
import { api, type MapSummary, type TrackMapDoc } from "@/api/rest";
import { TrackGeometry, type Pt } from "@/lib/trackGeometry";
import { buildArcs, coverAt, onlySelfCovered } from "@/lib/coverage";
import { buildMapDoc } from "@/lib/mapDoc";
import { blockingMessage, steps as buildSteps, TRACK_HIT_PX } from "@/lib/validate";
import { expandCorners, simplifyPathForEditing } from "@/lib/trackShape";

// Editor. Three tools:
//   繪製軌道 – click to append a point, rubber band follows the cursor, click the first
//             point (or double-click / Enter) to close the loop.
//   編輯軌道 – drag points to move, click a segment to insert, Delete removes, right-click
//             menu for set-as-start / reverse.
//   鏡頭     – click to drop a camera (auto id cam-1, cam-2…), drag to move, edit id/role
//             in the side list.
// Wheel = zoom at cursor, Space-drag / middle-drag = pan, Ctrl+Z / Ctrl+Y = undo / redo.
// Save emits real view_span / counting_point / role / optional pickup_zone fields via mapDoc.ts.
type Cam = {
  id: string;
  marker_px: Pt;
  role: string;
  table_id?: string;
  view_span_px?: Pt[];
  counting_point_px?: Pt;
  pickup_zone_px?: Pt[];
  // WI-12 (D-8b): true = span was auto-seeded by the editor and NOT yet confirmed by a human.
  // EDITOR-LOCAL ONLY. map-schema.md has no such field, so buildMapDoc() must never emit it;
  // a loaded map's spans are confirmed by definition (they passed the save gate once).
  span_auto?: boolean;
};
type Snapshot = { path: Pt[]; cameras: Cam[]; closed: boolean };
type Tool = "draw" | "edit" | "camera";

const ROLES = ["table", "source"];
const HIT_PX = 10;
// TRACK_HIT_PX (=8, D-3) is imported from lib/validate.ts — the save gate and the click
// tolerance must be the same number, or a click could place a point the gate then rejects.
const MIN_SCALE = 0.2;
const MAX_SCALE = 8;

const imageUrl = ref<string | null>(null);
const floorplanId = ref("fp_dev");
const maps = ref<MapSummary[]>([]);
const selectedVersion = ref<number | null>(null);
const loadedVersion = ref<number | null>(null);
const path = ref<Pt[]>([]);
// Operator-authored anchors. The dense Catmull-Rom-safe path is derived from this
// for rendering, validation and save, but the editor never exposes those generated points.
const renderPath = computed(() =>
  polyMode.value && path.value.length >= 3 ? expandCorners(path.value, closed.value) : path.value,
);
const canvasPath = computed(() => (tool.value === "draw" ? path.value : renderPath.value));
const closed = ref(true);
const cameras = ref<Cam[]>([]);
const tool = ref<Tool>("draw");
const guideStep = ref(1);
const leftScrollTop = ref(0);
const guideRef = ref<HTMLElement | null>(null);
const toolbarRef = ref<HTMLElement | null>(null);
const panelRef = ref<HTMLElement | null>(null);
const leftHeaderHeight = ref(268);
let leftRailObserver: ResizeObserver | null = null;

function measureLeftHeader() {
  leftHeaderHeight.value =
    (guideRef.value?.offsetHeight ?? 0) +
    (toolbarRef.value?.offsetHeight ?? 0) +
    10;
}

function scrollLeftRail(ev: WheelEvent) {
  if (panelRef.value) panelRef.value.scrollTop += ev.deltaY;
}
const hideIds = ref(false);
const showDirection = ref(true);
const coverageOn = ref(false);
const mapRef = ref<InstanceType<typeof MapCanvas> | null>(null);
const stageRef = ref<HTMLDivElement | null>(null);
const classColors = computed<Record<string, string>>(() => ({}));

const selVertex = ref<number | null>(null);
const selCam = ref<string | null>(null);
const hoverVertex = ref<number | null>(null);
const hoverCam = ref<string | null>(null);
const hoverSeg = ref<Pt | null>(null);
const rubber = ref<Pt | null>(null);
const snapClose = ref(false);
// D-15: on by default — a 迴轉壽司 conveyor is straight runs + rounded corners, so clicked
// points are corners to expand, not spline control points to interpolate.
const polyMode = ref(true);
const trackMiss = ref(false); // brief "click landed off the track" hint in the span sub-mode
let trackMissT: ReturnType<typeof setTimeout> | null = null;
function flashTrackMiss() {
  trackMiss.value = true;
  if (trackMissT) clearTimeout(trackMissT);
  trackMissT = setTimeout(() => (trackMiss.value = false), 900);
}

const view = reactive({ scale: 1, ox: 0, oy: 0 });
const panHeld = ref(false);
let panning: { x: number; y: number } | null = null;

const undoStack = ref<Snapshot[]>([]);
const redoStack = ref<Snapshot[]>([]);

const menu = ref<{ x: number; y: number; items: { label: string; act: () => void }[] } | null>(null);

const dupIds = computed(() => {
  const seen = new Set<string>();
  const dup = new Set<string>();
  for (const c of cameras.value) {
    if (seen.has(c.id)) dup.add(c.id);
    seen.add(c.id);
  }
  return dup;
});

// geometry + view_span arcs, shared by the coverage overlay and the save warnings
const coverageModel = computed(() => {
  if (renderPath.value.length < 2) return null;
  const g = new TrackGeometry(renderPath.value, closed.value);
  return { g, arcs: buildArcs(g, cameras.value) };
});
const coverageStats = computed(() => {
  const out = { red: 0, yellow: 0, green: 0, total: 0 };
  const m = coverageModel.value;
  if (!m || !m.arcs.length) return out;
  const { g, arcs } = m;
  const L = g.lengthPx;
  for (let i = 1; i < g.fine.length; i++) {
    const segLen = g.cum[i] - g.cum[i - 1];
    const sMid = (g.cum[i - 1] + g.cum[i]) / 2 / L;
    const n = coverAt(g, arcs, sMid);
    out.total += segLen;
    if (n === 0) out.red += segLen;
    else if (n === 1) out.yellow += segLen;
    else out.green += segLen;
  }
  return out;
});
const pct = (v: number) => (coverageStats.value.total ? Math.round((v / coverageStats.value.total) * 100) : 0);

// --------------------------------------------------------------------- history
const clonePts = (a?: Pt[]) => (a ? a.map((p) => [p[0], p[1]] as Pt) : undefined);
function cloneCam(c: Cam): Cam {
  return {
    ...c,
    marker_px: [c.marker_px[0], c.marker_px[1]] as Pt,
    view_span_px: clonePts(c.view_span_px),
    counting_point_px: c.counting_point_px
      ? ([c.counting_point_px[0], c.counting_point_px[1]] as Pt)
      : undefined,
    pickup_zone_px: clonePts(c.pickup_zone_px),
  };
}
function snapshot(): Snapshot {
  return {
    path: path.value.map((p) => [p[0], p[1]] as Pt),
    cameras: cameras.value.map(cloneCam),
    closed: closed.value,
  };
}
function pushHistory() {
  undoStack.value.push(snapshot());
  if (undoStack.value.length > 100) undoStack.value.shift();
  redoStack.value = [];
}
function restore(s: Snapshot) {
  path.value = s.path.map((p) => [p[0], p[1]] as Pt);
  cameras.value = s.cameras.map(cloneCam);
  closed.value = s.closed;
  selVertex.value = null;
  selCam.value = null;
}
function undo() {
  const s = undoStack.value.pop();
  if (!s) return;
  redoStack.value.push(snapshot());
  restore(s);
}
function redo() {
  const s = redoStack.value.pop();
  if (!s) return;
  undoStack.value.push(snapshot());
  restore(s);
}

// --------------------------------------------------------------------- coords
function canvasEl(): HTMLCanvasElement | null {
  return (mapRef.value?.canvas as HTMLCanvasElement | undefined) ?? null;
}
// The canvas uses object-fit: cover so the map fills the stage. The browser may crop equal
// amounts from the top/bottom or left/right; getBoundingClientRect() only reports the outer
// box, so pointer coordinates must include that crop before converting to backing pixels.
function clientToBacking(c: HTMLCanvasElement, clientX: number, clientY: number) {
  const r = c.getBoundingClientRect();
  const fit = Math.max(r.width / c.width, r.height / c.height);
  const cropX = (c.width * fit - r.width) / 2;
  const cropY = (c.height * fit - r.height) / 2;
  return {
    x: (clientX - r.left + cropX) / fit,
    y: (clientY - r.top + cropY) / fit,
    sx: 1 / fit,
    sy: 1 / fit,
  };
}
// client px -> world (image) px, plus k = one screen pixel expressed in world units
function toWorld(ev: MouseEvent): { p: Pt; k: number } | null {
  const c = canvasEl();
  if (!c) return null;
  const p = clientToBacking(c, ev.clientX, ev.clientY);
  return {
    p: [(p.x - view.ox) / view.scale, (p.y - view.oy) / view.scale],
    k: p.sx / view.scale,
  };
}
function toBacking(ev: MouseEvent): { x: number; y: number; sx: number; sy: number } | null {
  const c = canvasEl();
  if (!c) return null;
  return clientToBacking(c, ev.clientX, ev.clientY);
}
const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);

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
function projOnSeg(p: Pt, a: Pt, b: Pt): { d: number; at: Pt } {
  const abx = b[0] - a[0];
  const aby = b[1] - a[1];
  const len2 = abx * abx + aby * aby || 1;
  let t = ((p[0] - a[0]) * abx + (p[1] - a[1]) * aby) / len2;
  t = Math.max(0, Math.min(1, t));
  return { d: dist(p, [a[0] + t * abx, a[1] + t * aby]), at: [a[0] + t * abx, a[1] + t * aby] };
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
  const r = new TrackGeometry(renderPath.value, closed.value).snap(p);
  return dist(r.pt, p) <= tolWorld ? r : null;
}
// nearest on-track point, no tolerance — used while dragging a span endpoint along the track
function slideOnTrack(p: Pt): Pt | null {
  if (renderPath.value.length < 2) return null;
  return new TrackGeometry(renderPath.value, closed.value).snap(p).pt;
}
type CameraAnchorS = {
  cam: Cam;
  span?: number[];
  count?: number;
  zone?: number[];
};
function captureCameraAnchors(): CameraAnchorS[] {
  if (renderPath.value.length < 2) return [];
  const g = new TrackGeometry(renderPath.value, closed.value);
  return cameras.value.map((cam) => ({
    cam,
    span: cam.view_span_px?.map((p) => g.nearestS(p)),
    count: cam.counting_point_px ? g.nearestS(cam.counting_point_px) : undefined,
    zone: cam.pickup_zone_px?.map((p) => g.nearestS(p)),
  }));
}
function restoreCameraAnchors(anchors: CameraAnchorS[]) {
  if (!anchors.length || renderPath.value.length < 2) return;
  const g = new TrackGeometry(renderPath.value, closed.value);
  for (const a of anchors) {
    if (a.span) a.cam.view_span_px = a.span.map((s) => g.pointAt(s));
    if (a.count !== undefined) a.cam.counting_point_px = g.pointAt(a.count);
    if (a.zone) a.cam.pickup_zone_px = a.zone.map((s) => g.pointAt(s));
  }
}
function setPathKeepingCameraAnchors(next: Pt[]) {
  const anchors = captureCameraAnchors();
  path.value = next;
  restoreCameraAnchors(anchors);
  syncSpansBetweenCameras();
}
function hitEnd(arr: Pt[] | undefined, p: Pt, r: number): number | null {
  if (!arr) return null;
  for (let i = 0; i < arr.length; i++) if (dist(arr[i], p) <= r) return i;
  return null;
}
// project a click onto the camera's forward span arc s0 -> s1 (clamped to the arc ends)
function pointInSpan(cam: Cam, p: Pt): Pt | null {
  const sp = cam.view_span_px;
  if (sp?.length !== 2 || renderPath.value.length < 2) return null;
  const g = new TrackGeometry(renderPath.value, closed.value);
  const s0 = g.nearestS(sp[0]);
  const arcLen = g.forwardGap(s0, g.nearestS(sp[1]));
  let off = g.forwardGap(s0, g.nearestS(p)); // forward distance from upstream edge
  if (off > arcLen) off = off - arcLen < 1 - off ? arcLen : 0; // outside -> nearest edge
  return g.pointAt(s0 + off);
}
const selCamObj = computed(() => cameras.value.find((c) => c.id === selCam.value) ?? null);
const spanCount = computed(() => selCamObj.value?.view_span_px?.length ?? 0);
const zoneCount = computed(() => selCamObj.value?.pickup_zone_px?.length ?? 0);
// which on-track thing a canvas click in the camera sub-mode places
type PickMode = "span" | "count" | "zone";
const pickMode = ref<PickMode>("span");
watch(selCam, () => (pickMode.value = "span"));

// --------------------------------------------------------------------- pan / zoom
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

// --------------------------------------------------------------------- pointer
type Drag =
  | { kind: "vertex"; i: number }
  | { kind: "segment"; index: number; last: Pt; at: Pt; moved: boolean }
  | { kind: "camera"; id: string }
  | { kind: "span"; id: string; idx: number }
  | { kind: "zone"; id: string; idx: number };
let drag: Drag | null = null;
let armed = false; // push history on the first move of a select-drag, not on a bare click

function onDown(ev: MouseEvent) {
  menu.value = null;
  if (panHeld.value || ev.button === 1) {
    panning = { x: ev.clientX, y: ev.clientY };
    return;
  }
  if (guideStep.value < 2 || guideStep.value > 4) return;
  if (ev.button !== 0) return;
  const t = toWorld(ev);
  if (!t) return;
  const r = HIT_PX * t.k;

  if (tool.value === "camera") {
    const cid = hitCamera(t.p, r);
    if (cid) {
      selCam.value = cid;
      selVertex.value = null;
      drag = { kind: "camera", id: cid };
      armed = true;
      return;
    }
    // camera sub-mode: a camera is selected -> canvas clicks pick / drag its on-track points.
    // pickMode selects which: view_span (2) -> counting_point (1) -> pickup_zone (2, optional)
    const cam = selCamObj.value;
    if (cam) {
      const spEp = hitEnd(cam.view_span_px, t.p, HIT_PX * t.k);
      if (spEp !== null) {
        drag = { kind: "span", id: cam.id, idx: spEp };
        armed = true;
        return;
      }
      const zEp = hitEnd(cam.pickup_zone_px, t.p, HIT_PX * t.k);
      if (zEp !== null) {
        drag = { kind: "zone", id: cam.id, idx: zEp };
        armed = true;
        return;
      }
      const snapped = trackSnap(t.p, TRACK_HIT_PX * t.k);
      const sp = cam.view_span_px ?? [];

      if (pickMode.value === "count") {
        if (sp.length === 2 && snapped) {
          const cp = pointInSpan(cam, snapped.pt); // constrained to the span arc (WI-3)
          if (cp) ((pushHistory(), (cam.counting_point_px = cp)));
        } else if (!snapped) flashTrackMiss();
        return;
      }
      if (pickMode.value === "zone") {
        if (snapped) {
          pushHistory();
          const z = cam.pickup_zone_px ?? [];
          cam.pickup_zone_px = z.length >= 2 ? [snapped.pt] : [...z, snapped.pt];
        } else flashTrackMiss();
        return;
      }
      // pickMode === "span"
      if (snapped && cam.span_auto) {
        // WI-12: an auto span is only a suggestion. Clicking the track in span mode means
        // "I'll place it myself" — start a fresh pair rather than falling through to
        // "drop a new camera", which would be baffling.
        pushHistory();
        cam.view_span_px = [snapped.pt];
        cam.span_auto = false;
        return;
      }
      if (snapped && sp.length < 2) {
        pushHistory();
        cam.view_span_px = [...sp, snapped.pt];
        cam.span_auto = false; // WI-12: hand-placed points are confirmed by definition
        if (cam.view_span_px.length === 2) pickMode.value = "count"; // auto-advance
        return;
      }
      if (!snapped && sp.length < 2) {
        flashTrackMiss(); // still placing the span -> off-track click is a miss, not a new camera
        return;
      }
      // span already complete + click well off the track -> fall through and drop a new camera
    }
    pushHistory();
    const id = nextCamId();
    cameras.value = [
      ...cameras.value,
      { id, marker_px: slideOnTrack(t.p) ?? t.p, role: "table" },
    ];
    syncSpansBetweenCameras();
    selCam.value = id;
    selVertex.value = null;
    drag = { kind: "camera", id };
    return;
  }

  if (tool.value === "edit") {
    const vi = hitVertex(t.p, r);
    if (vi !== null) {
      selVertex.value = vi;
      selCam.value = null;
      drag = { kind: "vertex", i: vi };
      armed = true;
      return;
    }
    const seg = hitSegment(t.p, r);
    if (seg) {
      drag = { kind: "segment", index: seg.index, last: t.p, at: seg.at, moved: false };
      selCam.value = null;
      return;
    }
    selVertex.value = null;
    return;
  }

  // draw tool
  if (path.value.length >= 3 && dist(t.p, path.value[0]) < HIT_PX * 2 * t.k) {
    finishDraw();
    return;
  }
  pushHistory();
  path.value = [...path.value, t.p];
  selVertex.value = path.value.length - 1;
  drag = { kind: "vertex", i: selVertex.value };
}

function onMove(ev: MouseEvent) {
  if (panning) {
    const cb = toBacking(ev);
    if (cb) {
      view.ox += (ev.clientX - panning.x) * cb.sx;
      view.oy += (ev.clientY - panning.y) * cb.sy;
      panning = { x: ev.clientX, y: ev.clientY };
    }
    return;
  }
  const t = toWorld(ev);
  if (!t) return;

  if (drag) {
    const d = drag;
    if (armed) ((armed = false), pushHistory());
    if (d.kind === "vertex") {
      const di = d.i;
      setPathKeepingCameraAnchors(path.value.map((v, i) => (i === di ? t.p : v)));
    } else if (d.kind === "segment") {
      const dx = t.p[0] - d.last[0];
      const dy = t.p[1] - d.last[1];
      if (Math.hypot(dx, dy) > 0.01) {
        if (!d.moved) {
          pushHistory();
          d.moved = true;
        }
        const n = path.value.length;
        const a = (d.index - 1 + n) % n;
        const b = d.index % n;
        setPathKeepingCameraAnchors(
          path.value.map((v, i) =>
            i === a || i === b ? ([v[0] + dx, v[1] + dy] as Pt) : v,
          ),
        );
        d.last = t.p;
        selVertex.value = null;
        hoverSeg.value = null;
      }
    } else if (d.kind === "camera") {
      const c = cameras.value.find((x) => x.id === d.id);
      if (c) {
        c.marker_px = slideOnTrack(t.p) ?? t.p;
        syncSpansBetweenCameras();
      }
    } else {
      // span / zone endpoint: slide it along the track (always snapped, no tolerance)
      const c = cameras.value.find((x) => x.id === d.id);
      const on = slideOnTrack(t.p);
      const arr = d.kind === "span" ? c?.view_span_px : c?.pickup_zone_px;
      if (c && arr && on) {
        const nu = arr.map((v, i) => (i === d.idx ? on : v));
        if (d.kind === "span") {
          c.view_span_px = nu;
          c.span_auto = false; // WI-12: adjusting an endpoint is a human confirming the span
          syncSpansBetweenCameras();
        } else c.pickup_zone_px = nu;
      }
    }
    return;
  }

  // hover feedback (no button held)
  const r = HIT_PX * t.k;
  if (tool.value === "camera") {
    hoverCam.value = hitCamera(t.p, r);
    hoverVertex.value = null;
    hoverSeg.value = null;
    rubber.value = null;
  } else if (tool.value === "edit") {
    const vi = hitVertex(t.p, r);
    hoverVertex.value = vi;
    hoverSeg.value = vi === null ? (hitSegment(t.p, r)?.at ?? null) : null;
    hoverCam.value = null;
    rubber.value = null;
  } else {
    rubber.value = t.p;
    snapClose.value = path.value.length >= 3 && dist(t.p, path.value[0]) < HIT_PX * 2 * t.k;
    hoverVertex.value = snapClose.value ? 0 : null;
    hoverSeg.value = null;
    hoverCam.value = null;
  }
}

function onUp() {
  if (drag?.kind === "segment" && !drag.moved) {
    pushHistory();
    const next = [...path.value];
    next.splice(drag.index, 0, drag.at);
    setPathKeepingCameraAnchors(next);
    selVertex.value = drag.index;
  }
  panning = null;
  drag = null;
  armed = false;
}

function onLeave() {
  onUp();
  rubber.value = null;
  hoverVertex.value = null;
  hoverCam.value = null;
  hoverSeg.value = null;
}

function onDblClick() {
  if (tool.value === "draw" && path.value.length >= 3) finishDraw();
}

function finishDraw() {
  closed.value = true;
  tool.value = "edit";
  rubber.value = null;
  snapClose.value = false;
  hoverVertex.value = null;
}

// Keep this as a mode toggle for old UI muscle memory. It no longer bakes generated
// points into the editable path; renderPath/buildMapDoc derive them on demand.
function applyPolyline() {
  if (path.value.length < 3 || polyMode.value) return;
  pushHistory();
  polyMode.value = true;
  selVertex.value = null;
}

// --------------------------------------------------------------------- context menu
function onContext(ev: MouseEvent) {
  ev.preventDefault();
  const t = toWorld(ev);
  const stage = stageRef.value;
  if (!t || !stage) return;
  const r = HIT_PX * t.k;
  const sr = stage.getBoundingClientRect();
  const at = { x: ev.clientX - sr.left, y: ev.clientY - sr.top };
  const items: { label: string; act: () => void }[] = [];

  if (tool.value === "camera") {
    const cid = hitCamera(t.p, r);
    if (cid) {
      items.push({ label: `刪除 ${cid}`, act: () => removeCamera(cid) });
      const cam = cameras.value.find((c) => c.id === cid);
      if (cam?.view_span_px?.length === 2)
        items.push({ label: "交換上下游", act: () => swapSpan(cid) });
    }
  } else {
    const vi = hitVertex(t.p, r);
    if (vi !== null) {
      items.push({ label: `刪除點 #${vi + 1}`, act: () => removeVertex(vi) });
      if (vi !== 0) items.push({ label: "設為起點", act: () => setStart(vi) });
      items.push({ label: "反轉方向", act: () => reversePath() });
    } else {
      const seg = hitSegment(t.p, r);
      if (seg)
        items.push({
          label: "在此插入點",
          act: () => {
            pushHistory();
            const next = [...path.value];
            next.splice(seg.index, 0, seg.at);
            setPathKeepingCameraAnchors(next);
            selVertex.value = seg.index;
          },
        });
      else if (path.value.length > 1) items.push({ label: "反轉方向", act: () => reversePath() });
    }
  }
  menu.value = items.length ? { ...at, items } : null;
}
function runMenu(item: { label: string; act: () => void }) {
  item.act();
  menu.value = null;
}
function setStart(i: number) {
  pushHistory();
  path.value = [...path.value.slice(i), ...path.value.slice(0, i)];
  selVertex.value = 0;
}
function reversePath() {
  pushHistory();
  path.value = [...path.value].reverse();
  // spans/zones are stored as pixels; flipping travel direction would otherwise turn every
  // picked arc into its complement — swap each pair in the same undo step to preserve it (D-4)
  for (const c of cameras.value) {
    if (c.view_span_px?.length === 2) c.view_span_px = [c.view_span_px[1], c.view_span_px[0]];
    if (c.pickup_zone_px?.length === 2) c.pickup_zone_px = [c.pickup_zone_px[1], c.pickup_zone_px[0]];
  }
  selVertex.value = null;
}

// --------------------------------------------------------------------- edit ops
function removeVertex(i: number) {
  pushHistory();
  setPathKeepingCameraAnchors(path.value.filter((_, k) => k !== i));
  if (selVertex.value === i) selVertex.value = null;
  else if (selVertex.value !== null && selVertex.value > i) selVertex.value--;
}
function removeCamera(id: string) {
  pushHistory();
  cameras.value = cameras.value.filter((c) => c.id !== id);
  syncSpansBetweenCameras();
  if (selCam.value === id) selCam.value = null;
}
function swapSpan(id: string) {
  const c = cameras.value.find((x) => x.id === id);
  if (c?.view_span_px?.length !== 2) return;
  pushHistory();
  c.view_span_px = [c.view_span_px[1], c.view_span_px[0]];
}

// WI-12 (D-8b): seed a span so the operator adjusts instead of placing from scratch.
// AUTO_HALF_SPAN_S is normalised arc-length, so the default covers the same *fraction* of the
// loop on any floor-plan resolution. There is NO artifact backing this number — nothing in
// map-schema.md, api-contract.md or /api/cameras knows how far a camera actually sees, so this
// is a starting guess that MUST be confirmed (span_auto), never a measurement. 0.03 matches the
// span width the dev seed has always used.
const AUTO_HALF_SPAN_S = 0.03;
function autoSpan(marker: Pt): Partial<Cam> {
  if (renderPath.value.length < 2) return {};
  const g = new TrackGeometry(renderPath.value, closed.value);
  const s = g.nearestS(marker);
  return {
    view_span_px: [g.pointAt(s - AUTO_HALF_SPAN_S), g.pointAt(s + AUTO_HALF_SPAN_S)],
    span_auto: true,
  };
}

// A view is the track segment bounded by two adjacent cameras. Camera markers are projected
// onto the track, ordered by travel direction, then each camera owns the segment up to the
// next camera. This keeps the editor and fusion segment model identical and removes arbitrary
// hand-drawn field-of-view endpoints.
function syncSpansBetweenCameras() {
  if (renderPath.value.length < 2 || cameras.value.length < 2) return;
  const g = new TrackGeometry(renderPath.value, closed.value);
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
// Any deliberate act on the span means a human has looked at it.
function confirmSpan(id: string) {
  const c = cameras.value.find((x) => x.id === id);
  if (!c?.span_auto) return;
  pushHistory();
  c.span_auto = false;
}
function clearSpan(id: string) {
  const c = cameras.value.find((x) => x.id === id);
  if (!c?.view_span_px?.length) return;
  pushHistory();
  c.view_span_px = undefined;
  c.counting_point_px = undefined; // constrained to the span arc — stale once the span is gone
  c.span_auto = false; // cleared by hand -> whatever is placed next is the operator's own
}
function clearCounting(id: string) {
  const c = cameras.value.find((x) => x.id === id);
  if (!c?.counting_point_px) return;
  pushHistory();
  c.counting_point_px = undefined; // falls back to the upstream span edge (D-4)
}
function clearZone(id: string) {
  const c = cameras.value.find((x) => x.id === id);
  if (!c?.pickup_zone_px?.length) return;
  pushHistory();
  c.pickup_zone_px = undefined; // omitted -> server defaults it to the whole span
}
function renameCam(c: Cam, ev: Event) {
  const el = ev.target as HTMLInputElement;
  const v = el.value.trim();
  if (!v || v === c.id) {
    el.value = c.id;
    return;
  }
  pushHistory();
  if (selCam.value === c.id) selCam.value = v;
  c.id = v;
}
function setRole(c: Cam, ev: Event) {
  pushHistory();
  c.role = (ev.target as HTMLSelectElement).value;
  if (c.role !== "table") c.table_id = undefined; // source never carries a table_id
}
function setTableId(c: Cam, ev: Event) {
  const v = (ev.target as HTMLInputElement).value.trim();
  pushHistory();
  c.table_id = v || undefined;
}
function toggleClosed(ev: Event) {
  const anchors = captureCameraAnchors();
  pushHistory();
  closed.value = (ev.target as HTMLInputElement).checked;
  restoreCameraAnchors(anchors);
}
function togglePolyMode(ev: Event) {
  const anchors = captureCameraAnchors();
  pushHistory();
  polyMode.value = (ev.target as HTMLInputElement).checked;
  restoreCameraAnchors(anchors);
}
function editVertexCoord(i: number, axis: 0 | 1, ev: Event) {
  const n = Number((ev.target as HTMLInputElement).value);
  if (!Number.isFinite(n)) return;
  pushHistory();
  setPathKeepingCameraAnchors(path.value.map((v, k) => (k === i ? ([axis === 0 ? n : v[0], axis === 1 ? n : v[1]] as Pt) : v)));
}
function clearPath() {
  pushHistory();
  path.value = [];
  selVertex.value = null;
  tool.value = "draw";
}
function clearCameras() {
  pushHistory();
  cameras.value = [];
  selCam.value = null;
}

// --------------------------------------------------------------------- keyboard
function onKey(ev: KeyboardEvent) {
  const tag = (document.activeElement as HTMLElement | null)?.tagName;
  const typing = tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA";
  if (ev.code === "Space" && !typing) {
    panHeld.value = true;
    ev.preventDefault();
    return;
  }
  if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "z") {
    ev.preventDefault();
    ev.shiftKey ? redo() : undo();
    return;
  }
  if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "y") {
    ev.preventDefault();
    redo();
    return;
  }
  if (typing) return;
  if (ev.key === "Escape") {
    menu.value = null;
    selVertex.value = null;
    selCam.value = null;
    if (tool.value === "draw" && path.value.length >= 3) finishDraw();
  } else if (ev.key === "Enter" && tool.value === "draw" && path.value.length >= 3) {
    finishDraw();
  } else if (ev.key === "Delete" || ev.key === "Backspace") {
    if (selVertex.value !== null) removeVertex(selVertex.value);
    else if (selCam.value !== null) removeCamera(selCam.value);
  } else if (ev.key === "1") tool.value = "draw";
  else if (ev.key === "2") tool.value = "edit";
  else if (ev.key === "3") tool.value = "camera";
}
function onKeyUp(ev: KeyboardEvent) {
  if (ev.code === "Space") panHeld.value = false;
}
onMounted(() => {
  window.addEventListener("keydown", onKey);
  window.addEventListener("keyup", onKeyUp);
  loadCurrent();
  leftRailObserver = new ResizeObserver(measureLeftHeader);
  if (guideRef.value) leftRailObserver.observe(guideRef.value);
  if (toolbarRef.value) leftRailObserver.observe(toolbarRef.value);
  measureLeftHeader();
});
onUnmounted(() => {
  window.removeEventListener("keydown", onKey);
  window.removeEventListener("keyup", onKeyUp);
  leftRailObserver?.disconnect();
});

// --------------------------------------------------------------------- io
async function onFile(e: Event) {
  const f = (e.target as HTMLInputElement).files?.[0];
  if (f) {
    const localUrl = URL.createObjectURL(f);
    imageUrl.value = localUrl;
    try {
      const dims = await imageDimensions(localUrl);
      const fp = await api.uploadFloorplan(f, dims.width, dims.height);
      floorplanId.value = fp.id;
      imageUrl.value = api.floorplanFileUrl(fp.id);
      resetView();
    } catch (err) {
      alert(`底圖上傳失敗，請確認 backend 是否正常。\n\n錯誤:${errText(err)}`);
    }
  }
}

function imageDimensions(url: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => reject(new Error("cannot read image dimensions"));
    img.src = url;
  });
}

async function loadCurrent() {
  try {
    await refreshMaps();
    applyMap(await api.currentMap());
    tool.value = "edit";
    undoStack.value = [];
    redoStack.value = [];
  } catch {
    // no map yet — start blank in draw mode
  }
}

function applyMap(m: TrackMapDoc) {
  if (!m?.track?.path_px?.length) return;
  const savedPath = m.track.path_px.map((p) => [p[0], p[1]] as Pt);
  const loadedClosed = m.track.closed ?? true;
  const editorPath = Array.isArray(m._editor?.author_path_px)
    ? m._editor.author_path_px.map((p) => [p[0], p[1]] as Pt)
    : null;
  closed.value = loadedClosed;
  polyMode.value = m._editor?.poly_mode ?? true;
  path.value = editorPath?.length ? editorPath : simplifyPathForEditing(savedPath, loadedClosed);
  floorplanId.value = m.floorplan?.image_id ?? "fp_dev";
  imageUrl.value = api.floorplanFileUrl(floorplanId.value);
  const pair = (v: unknown): Pt[] | undefined =>
    Array.isArray(v) && v.length === 2 ? v.map((p) => [p[0], p[1]] as Pt) : undefined;
  const one = (v: unknown): Pt | undefined =>
    Array.isArray(v) && v.length === 2 && typeof v[0] === "number" ? [v[0], v[1]] : undefined;
  cameras.value = (m.cameras ?? []).map((c, i) => {
    const rec = c as Record<string, unknown>;
    return {
      id: String(rec.id ?? `cam-${i + 1}`),
      role: String(rec.role ?? "table"),
      table_id: typeof rec.table_id === "string" ? rec.table_id : undefined,
      marker_px: (rec.marker_px as Pt) ?? (rec.counting_point_px as Pt) ?? [0, 0],
      view_span_px: pair(rec.view_span_px),
      counting_point_px: one(rec.counting_point_px),
      pickup_zone_px: pair(rec.pickup_zone_px),
    };
  });
  if (!editorPath?.length && savedPath.length >= 2 && renderPath.value.length >= 2) {
    const oldG = new TrackGeometry(savedPath, loadedClosed);
    const newG = new TrackGeometry(renderPath.value, loadedClosed);
    for (const cam of cameras.value) {
      if (cam.view_span_px) cam.view_span_px = cam.view_span_px.map((p) => newG.pointAt(oldG.nearestS(p)));
      if (cam.counting_point_px) cam.counting_point_px = newG.pointAt(oldG.nearestS(cam.counting_point_px));
      if (cam.pickup_zone_px) cam.pickup_zone_px = cam.pickup_zone_px.map((p) => newG.pointAt(oldG.nearestS(p)));
    }
  }
  syncSpansBetweenCameras();
  loadedVersion.value = m.version ?? null;
  selectedVersion.value = loadedVersion.value;
}

async function refreshMaps() {
  try {
    maps.value = await api.listMaps();
  } catch {
    maps.value = [];
  }
}

async function loadSelectedMap() {
  if (!selectedVersion.value) return;
  try {
    applyMap(await api.getMap(selectedVersion.value));
    tool.value = "edit";
    undoStack.value = [];
    redoStack.value = [];
  } catch (e) {
    alert(`載入地圖版本失敗。\n\n錯誤:${errText(e)}`);
  }
}

async function activateLoadedMap() {
  if (!loadedVersion.value) return;
  try {
    await api.activateMap(loadedVersion.value);
    await refreshMaps();
  } catch (e) {
    alert(`啟用 v${loadedVersion.value} 失敗。\n\n錯誤:${errText(e)}`);
  }
}

// map-schema.md "Editor validation". The rules themselves live in lib/validate.ts so the
// WI-11 checklist below judges from the same source — a checklist that disagreed with the
// save gate would be worse than none.
const valInput = computed(() => ({
  path: renderPath.value,
  closed: closed.value,
  cameras: cameras.value,
}));
function preSaveBlock(): string | null {
  return blockingMessage(valInput.value);
}
// WI-11: the four steps, always visible, instead of only telling the operator at save time.
const steps = computed(() => buildSteps(valInput.value, !!imageUrl.value));
const blocking = computed(() => blockingMessage(valInput.value));
const guideSteps = computed(() => [
  { n: 1, label: "準備底圖", done: steps.value[0].done, disabled: false },
  { n: 2, label: "描繪軌道", done: steps.value[1].done, disabled: false },
  { n: 3, label: "放置鏡頭", done: steps.value[2].done, disabled: !steps.value[1].done },
  { n: 4, label: "設定鏡頭", done: steps.value[3].done, disabled: !steps.value[2].done },
  { n: 5, label: "檢查並儲存", done: !blocking.value, disabled: !steps.value[3].done },
]);
const currentStepReady = computed(() => {
  if (guideStep.value === 1) return true;
  if (guideStep.value === 2) return steps.value[1].done;
  if (guideStep.value === 3) return steps.value[2].done;
  if (guideStep.value === 4) return steps.value[3].done;
  return !blocking.value;
});
function goGuideStep(n: number) {
  const target = guideSteps.value[n - 1];
  if (!target || target.disabled) return;
  guideStep.value = n;
  if (n === 2) tool.value = path.value.length >= 3 ? "edit" : "draw";
  if (n >= 3 && n <= 4) {
    tool.value = "camera";
    if (n === 4 && !selCam.value && cameras.value.length) selCam.value = cameras.value[0].id;
  }
}

async function save() {
  syncSpansBetweenCameras();
  const block = preSaveBlock();
  if (block) {
    alert(block);
    return;
  }
  // WI-12: an auto-seeded span is a guess, not a measurement. Make the operator look at every
  // one before it becomes calibration data — a wrong span skews that camera's pos_norm and can
  // attribute plates to the wrong table.
  const unconfirmed = cameras.value.filter((c) => c.span_auto);
  if (unconfirmed.length) {
    const who = unconfirmed.map((c) => c.id).join(", ");
    if (
      !confirm(
        `這些鏡頭的視野範圍是編輯器自動預設的,還沒有人確認過:\n${who}\n\n` +
          `自動值只是猜測 — 相機實際看多遠只有裝機的人知道。` +
          `範圍標錯會讓盤子算到隔壁桌。\n\n仍要以預設值儲存嗎?`,
      )
    )
      return;
  }
  if (coverageStats.value.total && coverageStats.value.red > 0) {
    if (!confirm(`軌道有 ${pct(coverageStats.value.red)}% 沒有任何鏡頭覆蓋(紅色段),仍要儲存嗎?`)) return;
  }
  const cm = coverageModel.value;
  if (cm) {
    const selfOnly = cameras.value.filter(
      (c) => c.role === "table" && onlySelfCovered(cm.g, cm.arcs, c),
    );
    if (selfOnly.length) {
      const who = selfOnly.map((c) => c.table_id || c.id).join(", ");
      if (!confirm(`這些 table 鏡頭的取貨區只有自己覆蓋(建議與上/下游相機重疊):${who}。仍要儲存嗎?`)) return;
    }
  }
  const c = canvasEl();
  const doc = buildMapDoc({
    storeId: "store-001",
    imageId: floorplanId.value,
    width: c?.width ?? 1920,
    height: c?.height ?? 1080,
    path: renderPath.value,
    closed: closed.value,
    cameras: cameras.value,
    editor: {
      authorPath: path.value,
      polyMode: polyMode.value,
    },
  });
  // WI-9 (D-5): a failed POST used to reject silently — the operator saw nothing and could
  // not tell "saved" from "backend is down". Never leave the editor state changed on failure.
  let version: number;
  try {
    ({ version } = await api.saveMap(doc));
    loadedVersion.value = version;
    selectedVersion.value = version;
    await refreshMaps();
  } catch (e) {
    alert(`儲存失敗,地圖沒有存進後端。你畫的內容仍在編輯器中,請修正後再試。\n\n原因:${errText(e)}`);
    return;
  }
  if (confirm(`已存為 v${version}。要立即啟用嗎?(會通知 fusion server 重載)`)) {
    try {
      await api.activateMap(version);
      await refreshMaps();
    } catch (e) {
      alert(`v${version} 已儲存,但「啟用」失敗 — fusion server 仍在使用舊地圖。\n可稍後重新啟用該版本。\n\n原因:${errText(e)}`);
    }
  }
}

// WI-9: rest.ts throws `new Error(\`${status} ${body}\`)`; a network failure throws TypeError
// with no status. Surface something specific either way — never a bare "失敗".
function errText(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  return /failed to fetch|networkerror|load failed/i.test(m)
    ? `無法連線到後端 (${m})。請確認 backend 已啟動。`
    : m || "未知錯誤";
}
</script>

<template>
  <div class="editor">
    <section ref="guideRef" class="guide" :style="{ transform: `translateY(-${leftScrollTop}px)` }" @wheel.prevent="scrollLeftRail">
      <div class="guide-head">
        <div><span>地圖設定精靈</span><strong>依照步驟完成設定</strong></div>
        <small>第 {{ guideStep }} 步，共 5 步</small>
      </div>
      <select class="guide-select" :value="guideStep" @change="goGuideStep(Number(($event.target as HTMLSelectElement).value))">
        <option v-for="s in guideSteps" :key="s.n" :value="s.n" :disabled="s.disabled">
          {{ s.done ? "✓" : s.n }}　{{ s.label }}
        </option>
      </select>
      <ol class="guide-steps">
        <li v-for="s in guideSteps" :key="s.n">
          <button :class="{ active: guideStep === s.n, done: s.done }" :disabled="s.disabled" @click="goGuideStep(s.n)">
            <i>{{ s.done ? "✓" : s.n }}</i><span>{{ s.label }}</span>
          </button>
        </li>
      </ol>
    </section>

    <div ref="toolbarRef" class="toolbar" :style="{ transform: `translateY(-${leftScrollTop}px)` }" @wheel.prevent="scrollLeftRail">
      <template v-if="guideStep === 1">
        <label class="file-button">選擇店內平面圖<input type="file" accept="image/*" @change="onFile" /></label>
        <span class="step-help">先放入平面圖，後續會在圖上描出輸送帶；沒有底圖也可以直接下一步。</span>
      </template>
      <template v-else-if="guideStep === 2">
        <div class="tools"><button :class="{ on: tool === 'draw' }" @click="tool = 'draw'">繪製軌道</button><button :class="{ on: tool === 'edit' }" @click="tool = 'edit'">調整軌道</button></div>
        <span class="step-help">依輸送帶方向逐一點選轉角，最後點回起點完成軌道。</span>
      </template>
      <template v-else-if="guideStep === 3"><button class="primary" @click="tool = 'camera'">在地圖上放置鏡頭</button><span class="step-help">沿輸送帶順序點選鏡頭所在位置。</span></template>
      <template v-else-if="guideStep === 4"><span class="step-help">逐台填寫桌號；視野會自動連接到下一台鏡頭。</span></template>
      <template v-else><button class="primary" :disabled="!!blocking" @click="save">儲存並建立地圖版本</button><span class="step-help">確認右側項目全部完成後再儲存。</span></template>

      <div class="toolbar-end">
        <button v-if="guideStep > 1" @click="goGuideStep(guideStep - 1)">上一步</button>
        <button v-if="guideStep < 5" class="primary" :disabled="!currentStepReady" @click="goGuideStep(guideStep + 1)">下一步</button>
        <details class="advanced"><summary>進階工具</summary><div class="advanced-menu">
          <label><input type="checkbox" :checked="closed" @change="toggleClosed" /> 封閉環</label>
          <label><input v-model="showDirection" type="checkbox" /> 顯示方向</label>
          <label><input v-model="hideIds" type="checkbox" /> 隱藏編號</label>
          <label><input v-model="coverageOn" type="checkbox" /> 顯示覆蓋率</label>
          <button :disabled="!undoStack.length" @click="undo">復原</button><button :disabled="!redoStack.length" @click="redo">重做</button>
          <button @click="resetView">符合視窗</button><button v-if="guideStep === 2" @click="clearPath">清除軌道</button><button v-if="guideStep >= 3" @click="clearCameras">清除鏡頭</button>
          <select v-model.number="selectedVersion" class="version-select"><option :value="null" disabled>選地圖版本</option><option v-for="m in maps" :key="m.version" :value="m.version">v{{ m.version }}{{ m.active ? " (目前啟用)" : "" }}</option></select>
          <button :disabled="!selectedVersion" @click="loadSelectedMap">載入版本</button><button :disabled="!loadedVersion" @click="activateLoadedMap">啟用此版</button><button @click="refreshMaps">刷新</button>
        </div></details>
      </div>
    </div>

    <div
      v-if="coverageOn && coverageStats.total"
      class="coverage-bar"
    >
      <span><i class="sw green" /> ≥2 鏡頭 {{ pct(coverageStats.green) }}%</span>
      <span><i class="sw yellow" /> 1 鏡頭 {{ pct(coverageStats.yellow) }}%</span>
      <span><i class="sw red" /> 無 {{ pct(coverageStats.red) }}%</span>
      <span class="hint">依各鏡頭 view_span 弧段計算</span>
    </div>

    <div class="work">
      <div
        ref="stageRef"
        class="stage"
        :class="{ pan: panHeld, draw: tool === 'draw' }"
        @mousedown="onDown"
        @mousemove="onMove"
        @mouseup="onUp"
        @mouseleave="onLeave"
        @dblclick="onDblClick"
        @contextmenu="onContext"
        @wheel.prevent="onWheel"
      >
        <MapCanvas
          ref="mapRef"
          :image-url="imageUrl"
          :path="canvasPath"
          :control-path="path"
          :closed="closed"
          :cameras="cameras"
          :plates="[]"
          :class-colors="classColors"
          show-vertices
          :hide-ids="hideIds"
          :show-direction="showDirection"
          :drawing="tool === 'draw'"
          :rubber="rubber"
          :snap-close="snapClose"
          :selected-vertex="selVertex"
          :selected-camera-id="selCam"
          :hover-vertex="hoverVertex"
          :hover-camera-id="hoverCam"
          :hover-seg="hoverSeg"
          :coverage="coverageOn"
          :view="view"
        />
        <!-- The menu sits INSIDE .stage, which listens on mousedown/mouseup/dblclick. Only
             `click` used to be stopped, so pressing a menu item first ran onDown() on the
             stage underneath: in 繪製 mode that appended a point (and then 刪除點 removed the
             wrong index, because the array had just shifted); in 鏡頭 mode it dropped a new
             camera before deleting the old one. Stop the whole pointer sequence, not just
             the click. -->
        <ul
          v-if="menu"
          class="ctx"
          :style="{ left: menu.x + 'px', top: menu.y + 'px' }"
          @click.stop
          @mousedown.stop
          @mouseup.stop
          @dblclick.stop
          @contextmenu.stop.prevent
        >
          <li v-for="it in menu.items" :key="it.label" @click="runMenu(it)">{{ it.label }}</li>
        </ul>
      </div>

      <aside ref="panelRef" class="panel" :style="{ paddingTop: `${leftHeaderHeight}px` }" @scroll="leftScrollTop = ($event.target as HTMLElement).scrollTop">
        <!-- WI-11 (D-7i): the save gate's judgments, shown continuously instead of only as an
             alert at save time. Same source (lib/validate.ts), so it can never say "ready"
             while 儲存 refuses. -->
        <ol v-if="guideStep === 5" class="steps">
          <li v-for="s in steps" :key="s.n" :class="{ ok: s.done }">
            <span class="mark">{{ s.done ? "✓" : s.n }}</span>
            <span class="body">
              <b>{{ s.label }}</b>
              <em>{{ s.detail }}</em>
            </span>
          </li>
        </ol>

        <template v-if="guideStep === 1">
          <h4>先準備一張平面圖</h4>
          <p class="hint">按上方「選擇店內平面圖」。如果暫時沒有，也可以按下一步，之後再補。</p>
        </template>

        <template v-else-if="guideStep === 3 || guideStep === 4">
          <h4>鏡頭 · 共 {{ cameras.length }}</h4>
          <p class="move-hint">按住右側地圖上的鏡頭圓點，即可拖曳移動。</p>
          <p class="hint">{{ guideStep === 3 ? "點地圖空白處新增鏡頭，再依軌道順序調整位置。" : "逐台選擇鏡頭並完成桌號與視野設定。" }}</p>
          <ul v-if="guideStep === 3" class="list">
            <li
              v-for="c in cameras"
              :key="c.id"
              :class="{ sel: c.id === selCam, dup: dupIds.has(c.id) }"
              @click="selCam = c.id"
            >
              <strong class="camera-name">{{ c.id }}</strong>
              <button class="x" @click.stop="removeCamera(c.id)">✕</button>
            </li>
            <li v-if="!cameras.length" class="empty">還沒有鏡頭</li>
          </ul>
          <div v-else class="property-fields">
            <label>選擇鏡頭
              <select v-model="selCam">
                <option :value="null" disabled>請選擇鏡頭</option>
                <option v-for="c in cameras" :key="c.id" :value="c.id">{{ c.id }}{{ c.table_id ? ` · ${c.table_id}` : "" }}</option>
              </select>
            </label>
            <template v-if="selCamObj">
              <label>鏡頭編號<input class="cid" :value="selCamObj.id" @change="renameCam(selCamObj, $event)" /></label>
              <label>鏡頭用途
                <select :value="selCamObj.role" @change="setRole(selCamObj, $event)">
                  <option value="table">桌邊鏡頭</option>
                  <option value="source">出餐口鏡頭</option>
                </select>
              </label>
              <label v-if="selCamObj.role === 'table'">桌號
                <input class="tid" :class="{ need: !selCamObj.table_id }" :value="selCamObj.table_id ?? ''" placeholder="例如 T01" @change="setTableId(selCamObj, $event)" />
              </label>
            </template>
          </div>
          <p v-if="dupIds.size" class="warn">id 重複:{{ [...dupIds].join(", ") }}</p>

          <div v-if="guideStep === 4 && selCamObj" class="submode">
            <h5>{{ selCamObj.id }} · 軌道上的點</h5>
            <div class="tools">
              <button disabled :class="{ on: pickMode === 'span' }">
                相鄰鏡頭區段 · 自動
              </button>
              <button disabled :class="{ on: pickMode === 'count' }">
                鏡頭位置 · 自動
              </button>
              <button :class="{ on: pickMode === 'zone' }" @click="pickMode = 'zone'">
                取貨區 {{ zoneCount === 2 ? "✓" : "無" }}
              </button>
            </div>
            <p v-if="pickMode === 'span'" class="hint">
              此鏡頭到軌道方向的下一台鏡頭，會自動形成一個完整監控區段；移動鏡頭時同步更新。
            </p>
            <!-- WI-10 (D-7ii): operators ask why this must be marked at all. The answer comes
                 straight from mqtt-contract.md: the Pi reports pos_norm relative to its OWN
                 view (0=upstream edge, 1=downstream edge), so these two points are the only
                 thing that maps a detection onto the track. Do not claim auto-detection. -->
            <p v-else-if="pickMode === 'count'" class="hint">
              點軌道放<b>計數點</b>(限範圍內)。未放則預設用<b>上游端</b>(畫布虛線刻度)。
            </p>
            <p v-else class="hint">
              選填。點軌道放 2 點框出<b>取貨區</b> · 拖曳端點移動 · 不設則沿用整個視野範圍。
            </p>
            <!-- WI-12: unconfirmed auto span — say what it is and offer the one-click accept -->
            <p v-if="selCamObj.span_auto" class="warn">
              此範圍是<b>自動預設</b>的,還沒確認。相機實際看多遠只有裝機的人知道 —
              請拖曳兩端調整,或直接確認。
              <button class="inline" @click="confirmSpan(selCamObj.id)">確認這個範圍</button>
            </p>
            <p v-if="trackMiss" class="warn">請點在軌道線上(誤差 {{ TRACK_HIT_PX }}px 內)</p>
            <div class="row">
              <button v-if="zoneCount" @click="clearZone(selCamObj.id)">清除取貨區</button>
            </div>
          </div>
        </template>

        <template v-else-if="guideStep === 2">
          <h4>軌道點 · 共 {{ path.length }}<span v-if="!closed"> · 開放</span></h4>
          <!-- D-15 follow-up: explain the point explosion instead of letting it look broken -->
          <p v-if="path.length > 24" class="why">
            點數較多是<b>折線化</b>的結果:轉角被修成圓角、直線段自動補點,曲線才不會鼓出去。
            畫布上只有<b>起點</b>與<b>選取/滑過</b>的點會顯示成大圓,其餘是小點,仍可拖曳。
          </p>
          <p v-if="tool === 'draw'" class="hint">
            <template v-if="polyMode">只要點<b>轉角</b>就好(輸送帶的每個彎)。點<b>「1 起」</b>那個點 /
            雙擊 / Enter 收尾,系統會自動把轉角修成圓角、直線補點。</template>
            <template v-else>點畫布新增,線會依順序連。點<b>「1 起」</b>那個點 / 雙擊 / Enter 收尾封閉。</template>
            <br />右鍵點在某個點上可<b>刪除該點</b>;選取後按 Delete 也可以。
          </p>
          <p v-else class="hint">
            拖曳點移動 · 點線段插入 · 右鍵:刪除 / 設為起點 / 反轉方向 · Delete 刪除
          </p>
          <ol class="list">
            <li
              v-for="(p, i) in path"
              :key="i"
              :class="{ sel: i === selVertex }"
              @click="((selVertex = i), (tool = tool === 'draw' ? 'edit' : tool))"
            >
              <span class="idx">{{ i === 0 ? "起" : "#" + (i + 1) }}</span>
              <template v-if="i === selVertex && tool === 'edit'">
                <input class="co" type="number" :value="Math.round(p[0])" @click.stop
                  @change="editVertexCoord(i, 0, $event)" />
                <input class="co" type="number" :value="Math.round(p[1])" @click.stop
                  @change="editVertexCoord(i, 1, $event)" />
              </template>
              <code v-else>{{ Math.round(p[0]) }}, {{ Math.round(p[1]) }}</code>
              <button class="x" @click.stop="removeVertex(i)">✕</button>
            </li>
            <li v-if="!path.length" class="empty">還沒有點</li>
          </ol>
        </template>

        <template v-else>
          <h4>{{ blocking ? "還有項目未完成" : "地圖已可儲存" }}</h4>
          <p class="hint">{{ blocking ?? "按上方按鈕建立新的地圖版本。" }}</p>
        </template>
      </aside>
    </div>
  </div>
</template>

<style scoped>
.guide { margin-bottom: 14px; padding: 18px 20px; background: #fff; border: 1px solid #dfe8e5; border-radius: 14px; box-shadow: 0 5px 18px rgba(32,63,55,.045); }
.guide-select { display: none; }
.guide-head { display: flex; justify-content: space-between; align-items: end; margin-bottom: 15px; }.guide-head div { display: flex; flex-direction: column; gap: 3px; }.guide-head span, .guide-head small { color: #7a8783; font-size: 12px; }.guide-head strong { color: #29443d; font-size: 17px; }
.guide-steps { display: grid; grid-template-columns: repeat(5, 1fr); gap: 8px; margin: 0; padding: 0; list-style: none; }.guide-steps button { width: 100%; display: flex; align-items: center; gap: 8px; padding: 9px; background: #f7faf9; border-color: #e2e9e7; text-align: left; }.guide-steps button.active { background: #e6f4f0; border-color: #6eb5a3; color: #125f4e; }.guide-steps button.done:not(.active) { color: #397466; }.guide-steps i { flex: none; display: grid; place-items: center; width: 22px; height: 22px; border-radius: 50%; background: #e4ebe9; font-size: 11px; font-style: normal; }.guide-steps .active i, .guide-steps .done i { background: #2e9178; color: white; }
.toolbar {
  display: flex;
  gap: 10px;
  align-items: center;
  flex-wrap: wrap;
  margin-bottom: 10px;
  font-size: 13px;
  padding: 12px 14px;
  background: #fff;
  border: 1px solid #dfe8e5;
  border-radius: 12px;
}
.step-help { flex: 1; color: #667671; }.toolbar-end { margin-left: auto; display: flex; align-items: center; gap: 7px; }.primary, .file-button { background: #237e68 !important; color: #fff !important; border-color: #237e68 !important; }.primary:disabled { opacity: .4; }.file-button { padding: 7px 12px; border-radius: 7px; cursor: pointer; }.file-button input { display: none; }
.advanced { position: relative; }.advanced summary { cursor: pointer; color: #66736f; padding: 6px; }.advanced-menu { position: absolute; z-index: 30; right: 0; top: 34px; width: 270px; display: flex; flex-wrap: wrap; gap: 7px; padding: 12px; background: white; border: 1px solid #d8e2df; border-radius: 10px; box-shadow: 0 10px 28px rgba(35,63,56,.18); }.advanced-menu label { width: 100%; }.camera-name { flex: 1; color: #405650; }
.property-fields { display: grid; gap: 11px; margin-top: 10px; }.property-fields label { display: grid; gap: 5px; color: #667671; font-size: 12px; }.property-fields select, .property-fields input { width: 100%; min-height: 34px; background: #fff; color: #24312e; border: 1px solid #cfdad7; border-radius: 7px; padding: 5px 8px; }
@media (max-width: 900px) { .guide-steps { grid-template-columns: 1fr; }.guide-steps button { min-height: 38px; }.toolbar-end { width: 100%; margin-left: 0; }.work { flex-direction: column; }.panel { order: 0 !important; width: 100% !important; } }
.tools {
  display: flex;
  gap: 4px;
}
.tools button.on {
  background: #dff2ec;
  color: #126b58;
  border-color: #8bc8b8;
}
kbd {
  font: 10px monospace;
  background: #dce6e3;
  border-radius: 3px;
  padding: 0 3px;
  opacity: 0.7;
}
.sep {
  width: 1px;
  align-self: stretch;
  background: #d8e2df;
}
.coverage-bar {
  display: flex;
  gap: 16px;
  align-items: center;
  font-size: 12px;
  color: #52645f;
  background: #ffffff;
  border: 1px solid #dfe8e5;
  border-radius: 6px;
  padding: 6px 10px;
  margin-bottom: 10px;
  flex-wrap: wrap;
}
.sw {
  display: inline-block;
  width: 10px;
  height: 10px;
  border-radius: 2px;
  margin-right: 5px;
  vertical-align: middle;
}
.sw.green { background: #4fd1c5; }
.sw.yellow { background: #f6c453; }
.sw.red { background: #e06c75; }
.work {
  display: flex;
  gap: 12px;
  align-items: flex-start;
}
.stage {
  position: relative;
  flex: 1;
  min-width: 0;
  cursor: crosshair;
}
.stage.draw { cursor: crosshair; }
.stage.pan { cursor: grab; }
.ctx {
  position: absolute;
  z-index: 20;
  list-style: none;
  margin: 0;
  padding: 4px;
  min-width: 120px;
  background: #ffffff;
  border: 1px solid #d8e2df;
  border-radius: 6px;
  box-shadow: 0 8px 24px rgba(35, 63, 56, .16);
  font-size: 13px;
}
.ctx li {
  padding: 5px 10px;
  border-radius: 4px;
  cursor: pointer;
}
.ctx li:hover {
  background: #eef6f3;
}
.panel {
  order: -1;
  width: 260px;
  flex-shrink: 0;
  background: #ffffff;
  border: 1px solid #dfe8e5;
  border-radius: 12px;
  padding: 14px;
  font-size: 13px;
}
.panel h4 {
  margin: 0 0 4px;
}
.hint {
  color: #73817d;
  font-size: 11px;
  margin: 0 0 8px;
  line-height: 1.5;
}
/* WI-11: always-visible progress. Muted until done so it guides without shouting. */
.steps {
  list-style: none;
  margin: 0 0 14px;
  padding: 0 0 12px;
  border-bottom: 1px solid #e3ebe8;
}
.steps li {
  display: flex;
  gap: 8px;
  align-items: flex-start;
  padding: 3px 0;
}
.steps .mark {
  flex: none;
  width: 16px;
  height: 16px;
  margin-top: 1px;
  border-radius: 50%;
  border: 1px solid #4a5568;
  color: #8b95a4;
  font-size: 10px;
  line-height: 15px;
  text-align: center;
}
.steps li.ok .mark {
  border-color: #4cae7a;
  background: #4cae7a;
  color: #10141c;
}
.steps .body {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.steps b {
  color: #405650;
  font-size: 12px;
  font-weight: 500;
}
.steps li.ok b {
  color: #7f8a99;
}
.steps em {
  color: #7f8a99;
  font-size: 11px;
  font-style: normal;
  line-height: 1.45;
  word-break: break-word;
}
/* WI-10: the "why", not the "how" — quieter than .hint, set off by a rule. */
.why {
  color: #7f8a99;
  font-size: 11px;
  line-height: 1.5;
  margin: 0 0 8px;
  padding-left: 8px;
  border-left: 2px solid #3a4250;
}
.list {
  list-style: none;
  margin: 0;
  padding: 0;
  max-height: 58vh;
  overflow-y: auto;
}
.list li {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  padding: 3px 4px;
  border-radius: 4px;
  cursor: pointer;
}
.tid { width: 72px; }
.tid.need { border-color: #e06c75; }
.list li:hover { background: #f2f7f5; }
.list li.sel { background: #e8f4f0; outline: 1px solid #66ad9b; }
.list li.dup { outline: 1px solid #e06c75; }
.list li.empty {
  color: #6b7280;
  cursor: default;
  justify-content: center;
}
.list li.empty:hover { background: none; }
.idx { color: #9aa4b2; min-width: 30px; }
.list code { flex: 1; color: #405650; }
.cid,
.co,
.tid {
  min-width: 0;
  background: #ffffff;
  color: #24312e;
  border: 1px solid #cfdad7;
  border-radius: 4px;
  padding: 2px 6px;
  font: inherit;
}
.cid { flex: 1; }
.co { width: 58px; }
.list select {
  background: #ffffff;
  color: #24312e;
  border: 1px solid #cfdad7;
  border-radius: 4px;
  padding: 2px 4px;
}
.version-select {
  min-width: 150px;
  background: #ffffff;
  color: #24312e;
  border: 1px solid #cfdad7;
  border-radius: 5px;
  padding: 3px 8px;
  font: inherit;
}
.warn { color: #e06c75; font-size: 11px; margin: 8px 0 0; }
.inline {
  margin-left: 6px;
  padding: 1px 6px;
  font-size: 11px;
  vertical-align: baseline;
}
.submode {
  margin-top: 10px;
  padding-top: 8px;
  border-top: 1px solid #e3ebe8;
}
.submode h5 { margin: 0 0 4px; font-size: 12px; color: #405650; }
.submode .row { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 6px; }
button {
  background: #f2f7f5;
  color: #355149;
  border: 1px solid #d5e1dd;
  border-radius: 5px;
  padding: 3px 10px;
  cursor: pointer;
}
button:disabled { opacity: 0.4; cursor: default; }
button.x {
  padding: 0 6px;
  border-color: transparent;
  background: none;
  color: #9aa4b2;
}
button.x:hover { color: #e06c75; }

/* Desktop workspace: instructions and controls stay in a scrollable left rail while the
   entire map remains visible on the right. */
@media (min-width: 901px) {
  .editor {
    height: 100%;
    display: grid;
    grid-template-columns: 300px minmax(0, 1fr);
    grid-template-rows: auto auto minmax(0, 1fr);
    gap: 10px 14px;
    overflow: hidden;
  }
  .guide {
    grid-column: 1;
    grid-row: 1;
    z-index: 2;
    margin: 0 14px 0 0;
    padding: 14px 14px 12px;
    overflow: visible;
    background: transparent;
    border: 0;
    border-radius: 0;
    box-shadow: none;
    border-bottom: 1px solid #e1e9e6;
  }
  .guide-head { margin-bottom: 10px; }
  .guide-steps { display: none; }
  .guide-select { display: block; width: 100%; min-height: 36px; padding: 6px 9px; color: #29443d; background: #f7faf9; border: 1px solid #cfdad7; border-radius: 8px; }
  .toolbar {
    grid-column: 1;
    grid-row: 2;
    z-index: 2;
    margin: 0 14px 0 0;
    padding: 12px 14px;
    max-height: none;
    align-content: flex-start;
    overflow: visible;
    background: transparent;
    border: 0;
    border-radius: 0;
    border-bottom: 1px solid #e1e9e6;
  }
  .toolbar-end { width: 100%; margin-left: 0; flex-wrap: wrap; }
  .advanced { width: 100%; }
  .advanced summary { display: inline-block; }
  .advanced-menu {
    position: static;
    width: 100%;
    margin-top: 7px;
    box-shadow: none;
    border-color: #dfe8e5;
    background: #f7faf9;
  }
  .step-help { flex-basis: 100%; }
  .work { display: contents; }
  .panel {
    grid-column: 1;
    grid-row: 1 / 4;
    order: 0;
    width: auto;
    height: 100%;
    padding: 0 14px 14px;
    min-height: 0;
    max-height: 100%;
    overflow-x: hidden;
    overflow-y: scroll;
    scrollbar-gutter: stable;
    scrollbar-width: thin;
    scrollbar-color: #4f907e #dce9e5;
    overscroll-behavior: contain;
  }
  .panel::-webkit-scrollbar { width: 12px; }
  .panel::-webkit-scrollbar-track { background: #dce9e5; border-radius: 10px; }
  .panel::-webkit-scrollbar-thumb { background: #4f907e; border: 2px solid #dce9e5; border-radius: 10px; }
  .stage {
    grid-column: 2;
    grid-row: 1 / 4;
    align-self: stretch;
    width: 100%;
    height: 100%;
    min-height: 0;
    display: flex;
  }
  .stage :deep(.map-canvas) {
    flex: 1;
    width: 100%;
    height: 100%;
    max-height: none;
    object-fit: cover;
  }
  .coverage-bar { grid-column: 2; grid-row: 1; z-index: 5; align-self: start; margin: 8px; }
}
.move-hint { margin: 0 0 8px; padding: 8px 9px; color: #176653; background: #e9f5f1; border-radius: 7px; font-size: 12px; font-weight: 600; }
</style>
