// Drawing the conveyor outline: one mode that both adds and moves corner points.
//   click empty map      -> add a corner after the last one
//   drag a placed corner -> move it (no need to switch tools first)
//   click the start      -> close the loop and finish (closed tracks)
//   double-click / Enter -> finish without adding stray points
//   hold Shift           -> lock the new run to horizontal / vertical / 45°
import { dist, type Pt } from "@/lib/trackGeometry";
import type { EditorState } from "./editorState";
import type { EditorHistory } from "./useEditorHistory";
import type { TrackOps } from "./useTrackOps";
import { HIT_PX, type Drag } from "./editorTypes";

const ANGLE_STEP = Math.PI / 4;

/** Snap `to` onto the nearest 45° direction from `from`, keeping its distance along it. */
export function constrainAngle(from: Pt, to: Pt): Pt {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  if (!dx && !dy) return [to[0], to[1]];
  const angle = Math.round(Math.atan2(dy, dx) / ANGLE_STEP) * ANGLE_STEP;
  const ux = Math.cos(angle);
  const uy = Math.sin(angle);
  const along = dx * ux + dy * uy;
  return [from[0] + ux * along, from[1] + uy * along];
}

export function useTrackDrawing(s: EditorState, ops: TrackOps, history: EditorHistory) {
  const { path, closed, tool, selVertex, hoverVertex, hoverSeg, hoverCam, rubber, snapClose } = s;

  const lastPoint = (): Pt | undefined => path.value[path.value.length - 1];
  const nearStart = (p: Pt, k: number) =>
    closed.value && path.value.length >= 3 && dist(p, path.value[0]) < HIT_PX * 2 * k;

  function finishDraw() {
    if (path.value.length < (closed.value ? 3 : 2)) return;
    tool.value = "edit";
    rubber.value = null;
    snapClose.value = false;
    hoverVertex.value = null;
  }

  /** Mouse down while drawing. Returns a vertex drag when an existing corner was grabbed. */
  function drawDown(t: { p: Pt; k: number }, shift: boolean): Drag | null {
    if (nearStart(t.p, t.k)) {
      finishDraw();
      return null;
    }
    const grabbed = ops.hitVertex(t.p, HIT_PX * t.k);
    if (grabbed !== null) {
      // Also covers the second press of a double-click, so finishing adds no extra point.
      selVertex.value = grabbed;
      return { kind: "vertex", i: grabbed };
    }
    history.pushHistory();
    const last = lastPoint();
    path.value = [...path.value, shift && last ? constrainAngle(last, t.p) : t.p];
    selVertex.value = path.value.length - 1;
    return null;
  }

  function drawHover(t: { p: Pt; k: number }, shift: boolean) {
    const last = lastPoint();
    rubber.value = shift && last ? constrainAngle(last, t.p) : t.p;
    snapClose.value = nearStart(t.p, t.k);
    hoverVertex.value = snapClose.value ? 0 : ops.hitVertex(t.p, HIT_PX * t.k);
    hoverSeg.value = null;
    hoverCam.value = null;
  }

  /** Where a dragged corner lands; Shift keeps it square to the previous corner. */
  function vertexTarget(i: number, p: Pt, shift: boolean): Pt {
    const n = path.value.length;
    const prevIndex = i > 0 ? i - 1 : closed.value && n > 2 ? n - 1 : null;
    return shift && prevIndex !== null ? constrainAngle(path.value[prevIndex], p) : p;
  }

  return { finishDraw, drawDown, drawHover, vertexTarget };
}
