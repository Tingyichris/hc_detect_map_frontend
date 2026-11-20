// Undo / redo snapshots of the editable map (path, cameras, closed flag).
import type { Pt } from "@/lib/trackGeometry";
import type { EditorState } from "./editorState";
import type { Cam, Snapshot } from "./editorTypes";

const clonePts = (a?: Pt[]) => (a ? a.map((p) => [p[0], p[1]] as Pt) : undefined);

export function cloneCam(c: Cam): Cam {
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

export function useEditorHistory(s: EditorState) {
  const { path, cameras, closed, undoStack, redoStack, selVertex, selCam } = s;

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
  function restore(snap: Snapshot) {
    path.value = snap.path.map((p) => [p[0], p[1]] as Pt);
    cameras.value = snap.cameras.map(cloneCam);
    closed.value = snap.closed;
    selVertex.value = null;
    selCam.value = null;
  }
  function undo() {
    const snap = undoStack.value.pop();
    if (!snap) return;
    redoStack.value.push(snapshot());
    restore(snap);
  }
  function redo() {
    const snap = redoStack.value.pop();
    if (!snap) return;
    undoStack.value.push(snapshot());
    restore(snap);
  }
  function clearHistory() {
    undoStack.value = [];
    redoStack.value = [];
  }

  return { pushHistory, undo, redo, clearHistory };
}

export type EditorHistory = ReturnType<typeof useEditorHistory>;
