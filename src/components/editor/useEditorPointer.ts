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
    path, cameras, tool, guideStep, view, panHeld, selVertex, selCam, selCamObj, pickMode,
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

  // camera sub-mode: a camera is selected -> canvas clicks pick / drag its on-track points.
  // pickMode selects which: view_span (2) -> counting_point (1) -> pickup_zone (2, optional).
  // Returns true when the click was consumed.
  function pickOnSelectedCamera(cam: Cam, t: { p: Pt; k: number }): boolean {
    const snapped = ops.trackSnap(t.p, TRACK_HIT_PX * t.k);
    if (pickMode.value === "turn") {
      if (snapped) {
        pushHistory();
        cam.turn_point_px = snapped.pt;
      } else flashTrackMiss();
      return true;
    }
    const spEp = hitEnd(cam.view_span_px, t.p, HIT_PX * t.k);
    if (spEp !== null) {
      drag = { kind: "span", id: cam.id, idx: spEp };
      armed = true;
      return true;
    }
    const zEp = hitEnd(cam.pickup_zone_px, t.p, HIT_PX * t.k);
    if (zEp !== null) {
      drag = { kind: "zone", id: cam.id, idx: zEp };
      armed = true;
      return true;
    }
    const sp = cam.view_span_px ?? [];
    if (pickMode.value === "count") {
      if (sp.length === 2 && snapped) {
        const cp = ops.pointInSpan(cam, snapped.pt); // constrained to the span arc (WI-3)
        if (cp) ((pushHistory(), (cam.counting_point_px = cp)));
      } else if (!snapped) flashTrackMiss();
      return true;
    }
    if (pickMode.value === "zone") {
      if (snapped) {
        pushHistory();
        const z = cam.pickup_zone_px ?? [];
        cam.pickup_zone_px = z.length >= 2 ? [snapped.pt] : [...z, snapped.pt];
      } else flashTrackMiss();
      return true;
    }
    // pickMode === "span"
    if (snapped && cam.span_auto) {
      // WI-12: an auto span is only a suggestion. Clicking the track in span mode means
      // "I'll place it myself" — start a fresh pair rather than dropping a new camera.
      pushHistory();
      cam.view_span_px = [snapped.pt];
      cam.span_auto = false;
      return true;
    }
    if (snapped && sp.length < 2) {
      pushHistory();
      cam.view_span_px = [...sp, snapped.pt];
      cam.span_auto = false; // WI-12: hand-placed points are confirmed by definition
      if (cam.view_span_px.length === 2) pickMode.value = "count"; // auto-advance
      return true;
    }
    if (!snapped && sp.length < 2) {
      flashTrackMiss(); // still placing the span -> off-track click is a miss, not a new camera
      return true;
    }
    // span already complete + click well off the track -> drop a new camera
    return false;
  }

  function cameraDown(t: { p: Pt; k: number }, r: number) {
    const cid = ops.hitCamera(t.p, r);
    if (cid) {
      selCam.value = cid;
      selVertex.value = null;
      drag = { kind: "camera", id: cid };
      armed = true;
      return;
    }
    const cam = selCamObj.value;
    if (cam && pickOnSelectedCamera(cam, t)) return;
    // Step 4 is for configuring existing cameras only.  Do not create a new
    // camera when the operator clicks an empty part of the map.
    if (guideStep.value === 4) return;
    pushHistory();
    const id = ops.nextCamId();
    cameras.value = [...cameras.value, { id, marker_px: ops.slideOnTrack(t.p) ?? t.p, role: "table" }];
    ops.syncSpansBetweenCameras();
    selCam.value = id;
    selVertex.value = null;
    drag = { kind: "camera", id };
  }

  function editDown(t: { p: Pt; k: number }, r: number) {
    const vi = ops.hitVertex(t.p, r);
    if (vi !== null) {
      selVertex.value = vi;
      selCam.value = null;
      drag = { kind: "vertex", i: vi };
      armed = true;
      return;
    }
    const seg = ops.hitSegment(t.p, r);
    if (seg) {
      drag = { kind: "segment", index: seg.index, last: t.p, at: seg.at, moved: false };
      selCam.value = null;
      return;
    }
    selVertex.value = null;
  }

  function onDown(ev: MouseEvent) {
    if (ev.button === 2 || panHeld.value || ev.button === 1) {
      ev.preventDefault();
      panning = { x: ev.clientX, y: ev.clientY };
      return;
    }
    if (guideStep.value < 2 || guideStep.value > 4) return;
    if (ev.button !== 0) return;
    const t = ops.toWorld(ev);
    if (!t) return;
    const r = HIT_PX * t.k;
    if (tool.value === "camera") return cameraDown(t, r);
    if (tool.value === "edit") return editDown(t, r);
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
      // span / zone endpoint: slide it along the track (always snapped, no tolerance)
      const c = cameras.value.find((x) => x.id === d.id);
      const on = ops.slideOnTrack(p);
      const arr = d.kind === "span" ? c?.view_span_px : c?.pickup_zone_px;
      if (!c || !arr || !on) return;
      const nu = arr.map((v, i) => (i === d.idx ? on : v));
      if (d.kind === "span") {
        c.view_span_px = nu;
        c.span_auto = false; // WI-12: adjusting an endpoint is a human confirming the span
        ops.syncSpansBetweenCameras();
      } else c.pickup_zone_px = nu;
    }
  }

  // hover feedback (no button held)
  function hover(t: { p: Pt; k: number }, shift: boolean) {
    const r = HIT_PX * t.k;
    if (tool.value === "camera") {
      hoverCam.value = ops.hitCamera(t.p, r);
      hoverVertex.value = null;
      hoverSeg.value = null;
      rubber.value = null;
    } else if (tool.value === "edit") {
      const vi = ops.hitVertex(t.p, r);
      hoverVertex.value = vi;
      hoverSeg.value = vi === null ? (ops.hitSegment(t.p, r)?.at ?? null) : null;
      hoverCam.value = null;
      rubber.value = null;
    } else drawing.drawHover(t, shift);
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
    if (drag?.kind === "segment" && !drag.moved) {
      pushHistory();
      const next = [...path.value];
      next.splice(drag.index, 0, drag.at);
      ops.setPathKeepingCameraAnchors(next);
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
    if (tool.value === "draw") drawing.finishDraw();
  }

  return { onDown, onMove, onUp, onLeave, onDblClick, finishDraw: drawing.finishDraw };
}
