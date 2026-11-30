import type { Pt } from "@/lib/trackGeometry";

export type Cam = {
  id: string;
  source_id?: string;
  marker_px: Pt;
  role: string;
  table_id?: string;
  t_id?: number;
  view_span_px?: Pt[];
  counting_point_px?: Pt;
  pickup_zone_px?: Pt[];
  turn_point_px?: Pt;
  // WI-12 (D-8b): true = span was auto-seeded by the editor and NOT yet confirmed by a human.
  // EDITOR-LOCAL ONLY. map-schema.md has no such field, so buildMapDoc() must never emit it;
  // a loaded map's spans are confirmed by definition (they passed the save gate once).
  span_auto?: boolean;
};
export type Snapshot = { path: Pt[]; cameras: Cam[]; closed: boolean };
export type Tool = "draw" | "edit" | "camera";
// which on-track thing a canvas click in the camera sub-mode places
export type PickMode = "span" | "count" | "zone" | "turn";
export type CameraAnchorS = {
  cam: Cam;
  span?: number[];
  count?: number;
  zone?: number[];
};
export type Drag =
  | { kind: "vertex"; i: number }
  | { kind: "segment"; index: number; last: Pt; at: Pt; moved: boolean }
  | { kind: "camera"; id: string }
  | { kind: "span"; id: string; idx: number }
  | { kind: "zone"; id: string; idx: number };

export const ROLES = ["table", "source"];
export const HIT_PX = 10;
// TRACK_HIT_PX (=8, D-3) is imported from lib/validate.ts — the save gate and the click
// tolerance must be the same number, or a click could place a point the gate then rejects.
export const MIN_SCALE = 0.2;
export const MAX_SCALE = 8;

export const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
