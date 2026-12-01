// Mouse interaction on the editor canvas: pan, draw, drag vertices/segments/cameras/spans.
import type { Pt } from "@/lib/trackGeometry";
import { TRACK_HIT_PX } from "@/lib/validate";
import type { EditorState } from "./editorState";
import type { EditorHistory } from "./useEditorHistory";
import { hitEnd, type TrackOps } from "./useTrackOps";
import { HIT_PX, type Cam, type Drag } from "./editorTypes";
import { useTrackDrawing } from "./useTrackDrawing";

export function useEditorPointer(s: EditorState, ops: TrackOps, history: EditorHistory) {
  const {
    path, cameras, tool, view, panHeld, selVertex, selCam, selCamObj,
    hoverVertex, hoverCam, hoverSeg, rubber, trackMiss,
  } = s;
  const { pushHistory } = history;
  const drawing = useTrackDrawing(s, ops, history);
  let panning: { x: number; y: number } | null = null;
  let drag: Drag | null = null;
  let armed = false; // push history on the first move of a select-drag, not on a bare click
  let trackMissT: ReturnType<typeof setTimeout> | null = null;

  function flashTrackMiss() {
    trackMiss.value = true;
    if (trackMissT) clearTimeout(trackMissT);
    trackMissT = setTimeout(() => (trackMiss.value = false), 900);
  }

  /** Track point under a click, or null after flashing "click on the track". */
  function onTrack(t: { p: Pt; k: number }): Pt | null {
    const snapped = ops.trackSnap(t.p, TRACK_HIT_PX * 2 * t.k);
    if (!snapped) flashTrackMiss();
    return snapped?.pt ?? null;
  }

  // camera / turn tools: a click on a camera selects and drags it. The camera tool adds a
  // camera only when the click lands on the track, so a stray click elsewhere is not pulled
  // onto the track unnoticed; the turn tool sets the selected camera's turn point.
  function cameraDown(t: { p: Pt; k: number }, r: number) {
    const cid = ops.hitCamera(t.p, r);
    if (cid) {
      selCam.value = cid;
      selVertex.value = null;
      drag = { kind: "camera", id: cid };
      armed = true;
      return;
    }
    if (tool.value === "turn") {
      const cam = selCamObj.value;
      const at = cam ? onTrack(t) : null;
      if (cam && at) ((pushHistory(), (cam.turn_point_px = at)));
      return;
    }
    const at = onTrack(t);
    if (!at) return;
    pushHistory();
    const id = ops.nextCamId();
    cameras.value = [...cameras.value, { id, marker_px: at, role: "table" }];
    ops.syncSpansBetweenCameras();
    selCam.value = id;
    selVertex.value = null;
    drag = { kind: "camera", id };
  }

  function editDown(t: { p: Pt; k: number }, r: number) {
    const cam = selCamObj.value;
    const spanEnd = cam ? hitEnd(cam.view_span_px, t.p, r) : null;
    if (cam && spanEnd !== null) {
      drag = { kind: "span", id: cam.id, idx: spanEnd };
      armed = true;
      return;
    }
    const vi = ops.hitVertex(t.p, r);
    if (vi !== null) {
      selVertex.value = vi;
      selCam.value = null;
      drag = { kind: "vertex", i: vi };
      armed = true;
      return;
    }
    const cid = ops.hitCamera(t.p, r);
    if (cid) {
      selCam.value = cid;
      selVertex.value = null;
      drag = { kind: "camera", id: cid };
      armed = true;
      return;
    }
    const seg = ops.hitSegment(t.p, r);
    if (seg) {
      drag = { kind: "segment", index: seg.index, last: t.p, moved: false };
      selCam.value = null;
      return;
    }
    selVertex.value = null;
    selCam.value = null;
  }

  // insert tool: a click on a segment adds a corner there, which can be dragged right away
  function insertDown(t: { p: Pt; k: number }, r: number) {
    const seg = ops.hitSegment(t.p, r);
    if (!seg) return;
    pushHistory();
    const next = [...path.value];
    next.splice(seg.index, 0, seg.at);
    ops.setPathKeepingCameraAnchors(next);
    selVertex.value = seg.index;
    selCam.value = null;
    drag = { kind: "vertex", i: seg.index };
  }

  function onDown(ev: MouseEvent) {
    const panTool = tool.value === "pan" || tool.value === "floorplan";
    if (ev.button === 2 || panHeld.value || ev.button === 1 || panTool) {
      ev.preventDefault();
      panning = { x: ev.clientX, y: ev.clientY };
      return;
    }
    if (ev.button !== 0) return;
    const t = ops.toWorld(ev);
    if (!t) return;
    const r = HIT_PX * t.k;
    if (tool.value === "camera" || tool.value === "turn") return cameraDown(t, r);
    if (tool.value === "edit") return editDown(t, r);
    if (tool.value === "insert") return insertDown(t, r);
    drag = drawing.drawDown(t, ev.shiftKey);
    armed = drag !== null;
  }

  function dragTo(d: Drag, p: Pt, shift: boolean) {
    if (armed) ((armed = false), pushHistory());
    if (d.kind === "vertex") {
      const di = d.i;
      const target = drawing.vertexTarget(di, p, shift);
      ops.setPathKeepingCameraAnchors(path.value.map((v, i) => (i === di ? target : v)));
    } else if (d.kind === "segment") {
      const dx = p[0] - d.last[0];
      const dy = p[1] - d.last[1];
      if (Math.hypot(dx, dy) <= 0.01) return;
      if (!d.moved) {
        pushHistory();
        d.moved = true;
      }
      const n = path.value.length;
      const a = (d.index - 1 + n) % n;
      const b = d.index % n;
      ops.setPathKeepingCameraAnchors(
        path.value.map((v, i) => (i === a || i === b ? ([v[0] + dx, v[1] + dy] as Pt) : v)),
      );
      d.last = p;
      selVertex.value = null;
      hoverSeg.value = null;
    } else if (d.kind === "camera") {
      const c = cameras.value.find((x) => x.id === d.id);
      if (c) {
        c.marker_px = ops.slideOnTrack(p) ?? p;
        ops.syncSpansBetweenCameras();
      }
    } else {
      // span endpoint: slide it along the track (always snapped, no tolerance)
      const c = cameras.value.find((x) => x.id === d.id);
      const on = ops.slideOnTrack(p);
      if (!c?.view_span_px || !on) return;
      c.view_span_px = c.view_span_px.map((v, i) => (i === d.idx ? on : v));
      c.span_auto = false; // WI-12: adjusting an endpoint is a human confirming the span
      ops.syncSpansBetweenCameras();
    }
  }

  // hover feedback (no button held)
  function hover(t: { p: Pt; k: number }, shift: boolean) {
    const r = HIT_PX * t.k;
    if (tool.value === "draw") return drawing.drawHover(t, shift);
    rubber.value = null;
    const cameraTool = ["camera", "turn", "edit"].includes(tool.value);
    const vi = tool.value === "edit" ? ops.hitVertex(t.p, r) : null;
    hoverVertex.value = vi;
    hoverCam.value = cameraTool && vi === null ? ops.hitCamera(t.p, r) : null;
    const segTool = tool.value === "edit" || tool.value === "insert";
    hoverSeg.value = segTool && vi === null && !hoverCam.value ? (ops.hitSegment(t.p, r)?.at ?? null) : null;
  }

  function onMove(ev: MouseEvent) {
    if (panning) {
      const cb = ops.toBacking(ev);
      if (cb) {
        view.ox += (ev.clientX - panning.x) * cb.sx;
        view.oy += (ev.clientY - panning.y) * cb.sy;
        panning = { x: ev.clientX, y: ev.clientY };
      }
      return;
    }
    const t = ops.toWorld(ev);
    if (!t) return;
    if (drag) dragTo(drag, t.p, ev.shiftKey);
    else hover(t, ev.shiftKey);
  }

  function onUp() {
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
    if (tool.value === "draw") drawing.finishDraw();
  }

  return { onDown, onMove, onUp, onLeave, onDblClick, finishDraw: drawing.finishDraw };
}
