import { describe, it, expect } from "vitest";
import { buildMapDoc } from "../src/lib/mapDoc";
import type { Pt } from "../src/lib/trackGeometry";

// WI-7: the save() document builder must emit a schema-valid doc with no placeholders.

const PATH: Pt[] = [
  [120, 340],
  [430, 332],
  [760, 350],
  [1180, 520],
  [430, 720],
  [120, 540],
];

const base = {
  storeId: "store-001",
  imageId: "fp_local",
  width: 1920,
  height: 1080,
  path: PATH,
  closed: true,
};

describe("buildMapDoc", () => {
  it("stores belt speed and derives the loop travel-time seed", () => {
    const d = buildMapDoc({
      ...base,
      path: [[0, 0], [300, 0], [300, 400]],
      closed: false,
      speedMmPerSecond: 100,
      cameras: [],
    });
    expect(d.track).toMatchObject({
      belt_speed_mm_s: 100,
      approx_loop_seconds: 7,
    });
  });

  it("emits the schema top-level shape", () => {
    const d = buildMapDoc({ ...base, cameras: [] });
    expect(d.store_id).toBe("store-001");
    expect(d.floorplan).toEqual({ image_id: "fp_local", width_px: 1920, height_px: 1080 });
    expect(d.track).toEqual({ path_px: PATH, closed: true });
    expect(d.cameras).toEqual([]);
  });

  it("source camera: role + span + counting point, never a table_id", () => {
    const d = buildMapDoc({
      ...base,
      cameras: [
        {
          id: "cam_kitchen",
          role: "source",
          table_id: "T99", // stale value must not leak for a source camera
          view_span_px: [[120, 400], [230, 470]],
          counting_point_px: [150, 430],
        },
      ],
    });
    const c = d.cameras[0];
    expect(c).toStrictEqual({
      id: "cam_kitchen",
      source_id: "cam_kitchen",
      role: "source",
      view_span_px: [[120, 400], [230, 470]],
      counting_point_px: [150, 430],
    });
    expect("table_id" in c).toBe(false);
    expect("marker_px" in c).toBe(false); // placeholder removed
    expect("pickup_zone_px" in c).toBe(false);
  });

  it("table camera: table_id kept, counting point defaults to the upstream span edge", () => {
    const d = buildMapDoc({
      ...base,
      cameras: [
        {
          id: "cam_t01",
          role: "table",
          table_id: " T01 ",
          view_span_px: [[430, 332], [760, 350]],
          // counting_point_px unset -> default = view_span_px[0] (D-4)
          pickup_zone_px: [[440, 334], [740, 349]],
        },
      ],
    });
    const c = d.cameras[0] as Record<string, unknown>;
    expect(c.table_id).toBe("T01");
    expect(c.counting_point_px).toEqual([430, 332]);
    expect(c.pickup_zone_px).toEqual([[440, 334], [740, 349]]);
  });

  it("omits pickup_zone_px unless exactly two points", () => {
    const d = buildMapDoc({
      ...base,
      cameras: [
        {
          id: "cam_a",
          role: "table",
          table_id: "T02",
          view_span_px: [[430, 332], [760, 350]],
          pickup_zone_px: [[440, 334]],
        },
      ],
    });
    expect("pickup_zone_px" in (d.cameras[0] as object)).toBe(false);
  });
});

// WI-12 (D-8b): `span_auto` marks a span the editor guessed and nobody has confirmed. It is
// EDITOR-LOCAL STATE. map-schema.md has no such field and TrackMap.from_dict would carry it
// nowhere, so emitting it would be an unilateral schema extension. Lock that shut.
describe("WI-12 editor-local flags never reach the saved document", () => {
  const cam = {
    id: "cam_t01",
    role: "table",
    table_id: "T01",
    view_span_px: [
      [430, 332],
      [760, 350],
    ] as Pt[],
    span_auto: true,
  };

  it("span_auto is dropped from the emitted camera", () => {
    const d = buildMapDoc({ ...base, cameras: [cam] });
    expect(d.cameras[0]).not.toHaveProperty("span_auto");
  });

  it("an auto span is otherwise indistinguishable from a hand-placed one", () => {
    const withFlag = buildMapDoc({ ...base, cameras: [cam] });
    const { span_auto: _drop, ...confirmed } = cam;
    const without = buildMapDoc({ ...base, cameras: [confirmed] });
    expect(withFlag).toEqual(without);
  });

  it("the emitted camera carries only schema keys", () => {
    const d = buildMapDoc({ ...base, cameras: [cam] });
    expect(Object.keys(d.cameras[0]).sort()).toEqual(
      ["counting_point_px", "id", "role", "source_id", "table_id", "view_span_px"].sort(),
    );
  });
});
