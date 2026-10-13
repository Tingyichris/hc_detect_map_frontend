// Assemble the versioned map document from editor state, exactly per docs/map-schema.md.
// No placeholders: callers must have validated that every camera has a 2-point view_span_px
// (the pre-save gate does this). Kept as a pure function so it is unit-testable in isolation.

import type { Pt } from "./trackGeometry";

export type DocCam = {
  id: string;
  role: string;
  table_id?: string;
  view_span_px?: Pt[];
  counting_point_px?: Pt;
  pickup_zone_px?: Pt[];
};

export type BuildMapDocInput = {
  storeId: string;
  imageId: string;
  width: number;
  height: number;
  path: Pt[];
  closed: boolean;
  cameras: DocCam[];
  editor?: {
    authorPath?: Pt[];
    polyMode?: boolean;
  };
};

export function buildMapDoc(input: BuildMapDocInput) {
  const out: Record<string, unknown> = {
    store_id: input.storeId,
    floorplan: { image_id: input.imageId, width_px: input.width, height_px: input.height },
    track: { path_px: input.path, closed: input.closed },
    cameras: input.cameras.map((cam) => {
      const out: Record<string, unknown> = {
        id: cam.id,
        role: cam.role,
        view_span_px: cam.view_span_px,
        // default = upstream span edge (D-4)
        counting_point_px: cam.counting_point_px ?? cam.view_span_px?.[0],
      };
      if (cam.role === "table" && cam.table_id?.trim()) out.table_id = cam.table_id.trim();
      if (cam.pickup_zone_px?.length === 2) out.pickup_zone_px = cam.pickup_zone_px;
      return out;
    }),
  };
  if (input.editor?.authorPath?.length) {
    out._editor = {
      author_path_px: input.editor.authorPath,
      poly_mode: input.editor.polyMode ?? true,
    };
  }
  return out;
}
