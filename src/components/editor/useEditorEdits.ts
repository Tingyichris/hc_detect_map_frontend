// Side-panel edit operations and keyboard shortcuts for the map editor.
import type { Pt } from "@/lib/trackGeometry";
import type { EditorState } from "./editorState";
import type { EditorHistory } from "./useEditorHistory";
import type { TrackOps } from "./useTrackOps";
import { TOOLS, type Cam } from "./editorTypes";

export function useEditorEdits(
  s: EditorState,
  ops: TrackOps,
  history: EditorHistory,
  finishDraw: () => void,
) {
  const { path, cameras, closed, tool, selVertex, selCam, panHeld } = s;
  const { pushHistory, undo, redo } = history;
  const findCam = (id: string) => cameras.value.find((x) => x.id === id);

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
  function removeVertex(i: number) {
    pushHistory();
    ops.setPathKeepingCameraAnchors(path.value.filter((_, k) => k !== i));
    if (selVertex.value === i) selVertex.value = null;
    else if (selVertex.value !== null && selVertex.value > i) selVertex.value--;
  }
  function removeCamera(id: string) {
    pushHistory();
    cameras.value = cameras.value.filter((c) => c.id !== id);
    ops.syncSpansBetweenCameras();
    if (selCam.value === id) selCam.value = null;
  }
  // Any deliberate act on the span means a human has looked at it.
  function confirmSpan(id: string) {
    const c = findCam(id);
    if (!c?.span_auto) return;
    pushHistory();
    c.span_auto = false;
  }
  function clearZone(id: string) {
    const c = findCam(id);
    if (!c?.pickup_zone_px?.length) return;
    pushHistory();
    c.pickup_zone_px = undefined; // omitted -> server defaults it to the whole span
  }
  function clearTurnPoint(id: string) {
    const c = findCam(id);
    if (!c?.turn_point_px) return;
    pushHistory();
    c.turn_point_px = undefined;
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
    if (c.role !== "table") {
      c.table_id = undefined;
      c.t_id = undefined;
    }
  }
  function setTableId(c: Cam, code: string, id?: number) {
    pushHistory();
    c.table_id = code || undefined;
    c.t_id = id;
  }
  function setClosed(value: boolean) {
    if (closed.value === value) return;
    const anchors = ops.captureCameraAnchors();
    pushHistory();
    closed.value = value;
    ops.restoreCameraAnchors(anchors);
  }
  function editVertexCoord(i: number, axis: 0 | 1, ev: Event) {
    const n = Number((ev.target as HTMLInputElement).value);
    if (!Number.isFinite(n)) return;
    pushHistory();
    const moved = (v: Pt): Pt => [axis === 0 ? n : v[0], axis === 1 ? n : v[1]];
    ops.setPathKeepingCameraAnchors(path.value.map((v, k) => (k === i ? moved(v) : v)));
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
      if (ev.shiftKey) redo();
      else undo();
      return;
    }
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "y") {
      ev.preventDefault();
      redo();
      return;
    }
    if (typing) return;
    if (ev.key === "Escape") {
      selVertex.value = null;
      selCam.value = null;
      if (tool.value === "draw" && path.value.length >= 3) finishDraw();
    } else if (ev.key === "Enter" && tool.value === "draw" && path.value.length >= 3) {
      finishDraw();
    } else if (ev.key === "Delete" || ev.key === "Backspace") {
      if (selVertex.value !== null) removeVertex(selVertex.value);
      else if (selCam.value !== null) removeCamera(selCam.value);
    } else if (!ev.ctrlKey && !ev.metaKey && !ev.altKey) {
      const shortcut = TOOLS.find((item) => item.key === ev.key.toLowerCase());
      if (shortcut) tool.value = shortcut.id;
    }
  }
  function onKeyUp(ev: KeyboardEvent) {
    if (ev.code === "Space") panHeld.value = false;
  }

  return {
    setStart, reversePath, removeVertex, removeCamera, confirmSpan,
    clearZone, clearTurnPoint, renameCam, setRole, setTableId, setClosed, editVertexCoord, clearPath, clearCameras,
    onKey, onKeyUp,
  };
}
