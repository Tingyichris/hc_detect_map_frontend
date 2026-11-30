// Assemble the versioned map document from editor state, exactly per docs/map-schema.md.
// No placeholders: callers must have validated that every camera has a 2-point view_span_px
// (the pre-save gate does this). Kept as a pure function so it is unit-testable in isolation.

import type { Pt } from "./trackGeometry";

export type DocCam = {
  id: string;
  source_id?: string;
  role: string;
  table_id?: string;
  t_id?: number;
  view_span_px?: Pt[];
  counting_point_px?: Pt;
  pickup_zone_px?: Pt[];
  turn_point_px?: Pt;
};

export type BuildMapDocInput = {
  storeId: string;
  imageId: string;
  width: number;
  height: number;
  path: Pt[];
  closed: boolean;
  speedMmPerSecond?: number;
  cameras: DocCam[];
  editor?: {
    authorPath?: Pt[];
    pointScale?: number;
  };
};

export function buildMapDoc(input: BuildMapDocInput) {
  const segmentCount = input.closed ? input.path.length : Math.max(0, input.path.length - 1);
  let trackLengthMm = 0;
  for (let i = 0; i < segmentCount; i++) {
    const a = input.path[i];
    const b = input.path[(i + 1) % input.path.length];
    trackLengthMm += Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  const speed = input.speedMmPerSecond && input.speedMmPerSecond > 0
    ? input.speedMmPerSecond
    : undefined;
  const out: Record<string, unknown> = {
    store_id: input.storeId,
    floorplan: { image_id: input.imageId, width_px: input.width, height_px: input.height },
    track: {
      path_px: input.path,
      closed: input.closed,
      ...(speed
        ? {
            belt_speed_mm_s: speed,
            approx_loop_seconds: trackLengthMm / speed,
          }
        : {}),
    },
    cameras: input.cameras.map((cam) => {
      const out: Record<string, unknown> = {
        id: cam.id,
        source_id: cam.source_id?.trim() || cam.id,
        role: cam.role,
        view_span_px: cam.view_span_px,
        // default = upstream span edge (D-4)
        counting_point_px: cam.counting_point_px ?? cam.view_span_px?.[0],
      };
      if (cam.role === "table" && cam.table_id?.trim()) out.table_id = cam.table_id.trim();
      if (cam.role === "table" && cam.t_id !== undefined) out.t_id = cam.t_id;
      if (cam.pickup_zone_px?.length === 2) out.pickup_zone_px = cam.pickup_zone_px;
      if (cam.turn_point_px) out.turn_point_px = cam.turn_point_px;
      return out;
    }),
  };
  if (input.editor?.authorPath?.length) {
    out._editor = {
      author_path_px: input.editor.authorPath,
      point_scale: input.editor.pointScale ?? 1,
    };
  }
  return out;
}
