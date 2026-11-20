import { describe, it, expect } from "vitest";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { TrackGeometry, type Pt } from "../src/lib/trackGeometry";
import { buildArcs, coverAt, onlySelfCovered, type SpanCam } from "../src/lib/coverage";
import { buildMapDoc, type DocCam } from "../src/lib/mapDoc";
import fixtures from "./fixtures/editor-maps.json";

// Per-item validator assertions for the map-editor batch (frontend/docs/plans/map-editor.md,
// WI-2..WI-8). Lives outside tsconfig `include`, so it never enters `npm run typecheck`.
//
// Scope note (finding, see report): the batch's block/warn gate `preSaveBlock()` and the
// canvas helpers `reversePath()` / `setStart()` / `pointInSpan()` / `slideOnTrack()` live
// inside MapEditorView.vue `<script setup>` and are NOT exported, so they cannot be called
// here. What IS exported and covered: trackGeometry.ts, coverage.ts, mapDoc.ts. These specs
// exercise the pure math those SFC functions are built on and assert the fixture data
// triggers each documented rule; the SFC wrappers themselves are verified by inspection.

const TRACK_HIT_PX = 8; // MapEditorView.vue:32 (D-3)

type EditorCam = DocCam & SpanCam;
type Fixture = {
  name: string;
  expect: Record<string, unknown>;
  editor: { path: Pt[]; closed: boolean; cameras: EditorCam[] };
};
const MAPS = (fixtures.maps as unknown as Fixture[]);
const byName = (n: string) => {
  const m = MAPS.find((x) => x.name === n);
  if (!m) throw new Error(`fixture ${n} missing`);
  return m;
};

function distToPolyline(g: TrackGeometry, p: Pt): number {
  let best = Infinity;
  for (let i = 1; i < g.fine.length; i++) {
    const [ax, ay] = g.fine[i - 1];
    const [bx, by] = g.fine[i];
    const abx = bx - ax;
    const aby = by - ay;
    const len2 = abx * abx + aby * aby || 1;
    let t = ((p[0] - ax) * abx + (p[1] - ay) * aby) / len2;
    t = Math.max(0, Math.min(1, t));
    best = Math.min(best, Math.hypot(p[0] - (ax + t * abx), p[1] - (ay + t * aby)));
  }
  return best;
}

// mirror of MapEditorView.vue coverageStats: colour each fine segment by its midpoint s
function classify(g: TrackGeometry, cams: SpanCam[]) {
  const arcs = buildArcs(g, cams);
  const L = g.lengthPx;
  const out = { red: 0, yellow: 0, green: 0 };
  for (let i = 1; i < g.fine.length; i++) {
    const sMid = (g.cum[i - 1] + g.cum[i]) / 2 / L;
    const n = coverAt(g, arcs, sMid);
    if (n === 0) out.red++;
    else if (n === 1) out.yellow++;
    else out.green++;
  }
  return out;
}

function geom(f: Fixture) {
  return new TrackGeometry(f.editor.path, f.editor.closed);
}

// -------------------------------------------------------------- WI-6: coverage overlay
describe("WI-6 coverage overlay colours match the strict definition (green n>=2 / yellow n==1 / red n==0)", () => {
  it("clean-loop-full-coverage: every fine segment is green, none yellow/red", () => {
    const f = byName("clean-loop-full-coverage");
    const c = classify(geom(f), f.editor.cameras);
    expect(c.red).toBe(0);
    expect(c.yellow).toBe(0);
    expect(c.green).toBeGreaterThan(0);
  });

  it("coverage-gap: has a red stretch AND a yellow AND a green stretch", () => {
    const f = byName("coverage-gap");
    const c = classify(geom(f), f.editor.cameras);
    expect(c.red).toBeGreaterThan(0);
    expect(c.yellow).toBeGreaterThan(0);
    expect(c.green).toBeGreaterThan(0);
  });

  it("open-path: forward arcs do not wrap; union covers the path (no red), overlap is green", () => {
    const f = byName("open-path");
    const g = geom(f);
    expect(g.closed).toBe(false);
    // forwardGap is a plain difference when open (no % 1.0) — mirror of geometry.py:118
    expect(g.forwardGap(0.2, 0.5)).toBeCloseTo(0.3, 12);
    expect(g.forwardGap(0.5, 0.2)).toBeCloseTo(-0.3, 12);
    const c = classify(g, f.editor.cameras);
    expect(c.red).toBe(0);
    expect(c.green).toBeGreaterThan(0);
    expect(c.yellow).toBeGreaterThan(0);
  });

  it("save-warnings fixture surfaces BOTH map-schema warnings: "
    + "a red stretch and a table covered only by its own camera", () => {
    const f = byName("save-warnings-red-and-self-only");
    const g = geom(f);
    const arcs = buildArcs(g, f.editor.cameras);
    // warning 1: red stretch
    expect(classify(g, f.editor.cameras).red).toBeGreaterThan(0);
    // warning 2: role:table whose pickup zone is covered by only its own camera
    const selfOnly = f.editor.cameras.filter(
      (c) => c.role === "table" && onlySelfCovered(g, arcs, c),
    );
    expect(selfOnly.map((c) => c.id)).toEqual([f.expect.self_only_cam]);
  });

  it("cameras without a 2-point span contribute no arc (neutral, not counted)", () => {
    const f = byName("camera-missing-span");
    expect(buildArcs(geom(f), f.editor.cameras)).toHaveLength(0);
  });
});

// ---------------------------------------------- WI-2: view_span forward arc + endpoint drag
describe("WI-2 view_span_px forward arc direction s0->s1 (D-4), incl. an arc crossing s=0", () => {
  it("span-arc-crosses-s0: forward arc wraps past s=0 and its length is forwardGap(s0,s1)", () => {
    const f = byName("span-arc-crosses-s0");
    const g = geom(f);
    const cam = f.editor.cameras.find((c) => c.id === f.expect.arc_wraps)!;
    const s0 = g.nearestS(cam.view_span_px![0]);
    const s1 = g.nearestS(cam.view_span_px![1]);
    expect(s1).toBeLessThan(s0); // downstream edge is "before" upstream in raw s -> arc must wrap
    const arcLen = g.forwardGap(s0, s1);
    expect(arcLen).toBeGreaterThan(0);
    expect(arcLen).toBeCloseTo(((s1 - s0) % 1 + 1) % 1, 12);
    // a point just past s=0 (inside the wrapped arc) is covered; the loop's far side is not
    const arcs = buildArcs(g, f.editor.cameras);
    const insideWrap = (s1 + 1 + s0) / 2 % 1; // midpoint of the wrapped arc, lands after s=0 wrap or before
    expect(coverAt(g, arcs, (s0 + arcLen * 0.5) % 1)).toBe(1); // mid-arc -> covered
    expect(coverAt(g, arcs, (s1 + arcLen) % 1)).toBe(0); // just past downstream edge -> not covered
    void insideWrap;
  });

  it("buildArcs stores s0 = nearestS(view_span_px[0]) (upstream first-placed edge, D-4)", () => {
    const f = byName("clean-loop-full-coverage");
    const g = geom(f);
    const arcs = buildArcs(g, f.editor.cameras);
    for (const cam of f.editor.cameras) {
      const a = arcs.find((x) => x.id === cam.id)!;
      expect(a.s0).toBeCloseTo(g.nearestS(cam.view_span_px![0]), 12);
      expect(a.len).toBeCloseTo(g.forwardGap(a.s0, g.nearestS(cam.view_span_px![1])), 12);
    }
  });

  it("dragging a span endpoint keeps it on the fine polyline (slideOnTrack === g.snap(p).pt)", () => {
    const f = byName("clean-loop-full-coverage");
    const g = geom(f);
    // off-path pixels the operator might drag an endpoint to
    for (const p of [[500, 200], [900, 300], [300, 800], [1300, 600], [60, 400]] as Pt[]) {
      const on = g.snap(p).pt; // MapEditorView.slideOnTrack is exactly this
      expect(distToPolyline(g, on)).toBeLessThan(1e-6);
    }
  });
});

// -------------------------------- WI-2 items 3-4: covered arc invariant under reverse / setStart
describe("WI-2 covered arc is preserved across a direction flip (reverse+swap, D-4) "
  + "and rotation-invariant across setStart", () => {
  const f = byName("clean-loop-full-coverage");
  const PATH = f.editor.path;
  const CAMS = f.editor.cameras;

  // sample physical pixels along the ORIGINAL polyline; "covered" is a per-camera boolean vector
  function coverVectors(path: Pt[], closed: boolean, cams: SpanCam[]) {
    const g0 = new TrackGeometry(PATH, f.editor.closed);
    const probes: Pt[] = [];
    for (let k = 0; k < 120; k++) probes.push(g0.pointAt(k / 120));
    const g = new TrackGeometry(path, closed);
    const arcs = buildArcs(g, cams);
    return arcs.map((a) => probes.map((px) => g.forwardGap(a.s0, g.nearestS(px)) <= a.len + 1e-9));
  }
  const base = coverVectors(PATH, f.editor.closed, CAMS);

  it("reversePath() with the D-4 pair swap leaves every camera's covered pixels identical", () => {
    const rPath = [...PATH].reverse();
    const rCams = CAMS.map((c) => ({
      ...c,
      view_span_px: [c.view_span_px![1], c.view_span_px![0]],
      pickup_zone_px: c.pickup_zone_px ? [c.pickup_zone_px[1], c.pickup_zone_px[0]] : undefined,
    }));
    expect(coverVectors(rPath, f.editor.closed, rCams)).toEqual(base);
  });

  it("reversing WITHOUT the swap corrupts coverage (proves the swap is load-bearing, R7)", () => {
    const rPath = [...PATH].reverse();
    expect(coverVectors(rPath, f.editor.closed, CAMS)).not.toEqual(base);
  });

  it("setStart() (rotate loop origin) needs no compensation — covered pixels identical", () => {
    for (const i of [1, 2, 3, 4]) {
      const sPath = [...PATH.slice(i), ...PATH.slice(0, i)];
      expect(coverVectors(sPath, f.editor.closed, CAMS)).toEqual(base);
    }
  });

  it("交換上下游 (per-camera swap of view_span_px[0]<->[1]) yields the complementary arc", () => {
    const g = geom(f);
    const cam = CAMS[1];
    const a0 = buildArcs(g, [cam])[0];
    const swapped = { ...cam, view_span_px: [cam.view_span_px![1], cam.view_span_px![0]] };
    const a1 = buildArcs(g, [swapped])[0];
    expect(a1.len).toBeCloseTo(g.closed ? 1 - a0.len : -a0.len, 9);
  });
});

// ------------------------------------------------------ WI-3: counting_point picking + default
describe("WI-3 counting_point_px is on the path and its s is inside the span arc; default = upstream edge", () => {
  it("buildMapDoc defaults counting_point_px to view_span_px[0] when unset (D-4)", () => {
    const doc = buildMapDoc({
      storeId: "s", imageId: "fp_local", width: 1920, height: 1080,
      path: byName("clean-loop-full-coverage").editor.path, closed: true,
      cameras: [{ id: "c", role: "source", view_span_px: [[430, 332], [760, 350]] }],
    });
    expect((doc.cameras[0] as Record<string, unknown>).counting_point_px).toEqual([430, 332]);
  });

  it("every camera in every blocking-valid fixture: counting_point s lies within [0, arcLen] of the span", () => {
    for (const name of ["clean-loop-full-coverage", "coverage-gap", "open-path", "save-warnings-red-and-self-only"]) {
      const f = byName(name);
      const g = geom(f);
      for (const cam of f.editor.cameras) {
        const doc = buildMapDoc({
          storeId: "s", imageId: "fp_local", width: 1920, height: 1080,
          path: f.editor.path, closed: f.editor.closed, cameras: [cam],
        }).cameras[0] as { view_span_px: Pt[]; counting_point_px: Pt };
        const s0 = g.nearestS(doc.view_span_px[0]);
        const arcLen = g.forwardGap(s0, g.nearestS(doc.view_span_px[1]));
        const off = g.forwardGap(s0, g.nearestS(doc.counting_point_px));
        expect(distToPolyline(g, doc.counting_point_px)).toBeLessThan(TRACK_HIT_PX);
        expect(off).toBeGreaterThanOrEqual(-1e-9);
        expect(off).toBeLessThanOrEqual((f.editor.closed ? arcLen : Math.abs(arcLen)) + 1e-9);
      }
    }
  });

  it("counting-point-outside-span-arc fixture: counting s is beyond arcLen (what preSaveBlock must catch)", () => {
    const f = byName("counting-point-outside-span-arc");
    const g = geom(f);
    const cam = f.editor.cameras[0];
    const s0 = g.nearestS(cam.view_span_px![0]);
    const arcLen = g.forwardGap(s0, g.nearestS(cam.view_span_px![1]));
    const off = g.forwardGap(s0, g.nearestS(cam.counting_point_px!));
    expect(off).toBeGreaterThan(arcLen + 1e-6);
  });
});

// ----------------------------------------------------------- WI-4: table_id + role wiring
describe("WI-4 table_id iff role==table", () => {
  const build = (cam: DocCam, path = byName("clean-loop-full-coverage").editor.path) =>
    buildMapDoc({ storeId: "s", imageId: "fp_local", width: 1920, height: 1080, path, closed: true, cameras: [cam] })
      .cameras[0] as Record<string, unknown>;

  it("source camera never carries table_id, even with a stale value in state", () => {
    const c = build({
      id: "src", role: "source", table_id: "T99",
      view_span_px: [[120, 340], [430, 332]], counting_point_px: [120, 340],
    });
    expect("table_id" in c).toBe(false);
  });

  it("table camera with a table_id keeps it (trimmed)", () => {
    const c = build({
      id: "t", role: "table", table_id: "  T07 ",
      view_span_px: [[120, 340], [430, 332]], counting_point_px: [120, 340],
    });
    expect(c.table_id).toBe("T07");
  });

  it("table-camera-missing-table-id fixture: doc has role table and NO table_id key "
    + "(preSaveBlock must block this)", () => {
    const f = byName("table-camera-missing-table-id");
    const c = build(f.editor.cameras[0], f.editor.path);
    expect(c.role).toBe("table");
    expect("table_id" in c).toBe(false);
    // and the rule the SFC gate applies:
    const offenders = f.editor.cameras.filter((x) => x.role === "table" && !x.table_id?.trim());
    expect(offenders.map((x) => x.id)).toEqual(["cam_notable"]);
  });
});

// ----------------------------------------------------------- WI-5: pickup_zone_px (optional)
describe("WI-5 pickup_zone_px: absent unless exactly 2 on-path points", () => {
  const f = byName("clean-loop-full-coverage");
  const build = (cam: DocCam) =>
    buildMapDoc({
      storeId: "s", imageId: "fp_local", width: 1920, height: 1080,
      path: f.editor.path, closed: true, cameras: [cam],
    })
      .cameras[0] as Record<string, unknown>;

  it("unset => no pickup_zone_px key", () => {
    const c = build(f.editor.cameras.find((x) => x.id === "cam_c")!); // cam_c has no zone
    expect("pickup_zone_px" in c).toBe(false);
  });

  it("set => 2 points, each on the fine polyline", () => {
    const cam = f.editor.cameras.find((x) => x.id === "cam_b")!; // cam_b has a zone
    const c = build(cam);
    const zone = c.pickup_zone_px as Pt[];
    expect(zone).toHaveLength(2);
    const g = geom(f);
    for (const p of zone) expect(distToPolyline(g, p)).toBeLessThan(TRACK_HIT_PX);
  });

  it("1 point => key dropped", () => {
    const c = build({
      id: "z1", role: "table", table_id: "T1",
      view_span_px: [[120, 340], [430, 332]], counting_point_px: [120, 340],
      pickup_zone_px: [[200, 340]],
    });
    expect("pickup_zone_px" in c).toBe(false);
  });
});

// ------------------------------------------- WI-7: schema-valid save() + write docs for Python
const GENERATED: { name: string; expect_from_dict: unknown; doc: unknown }[] = [];

describe("WI-7 buildMapDoc emits a doc that passes map-schema 'Editor validation' for blocking-valid fixtures", () => {
  for (const f of MAPS) {
    it(`${f.name}: top-level shape + per-camera fields`, () => {
      const doc = buildMapDoc({
        storeId: "store-001", imageId: "fp_local", width: 1920, height: 1080,
        path: f.editor.path, closed: f.editor.closed, cameras: f.editor.cameras,
      });
      GENERATED.push({
        name: f.name,
        expect_from_dict: (f.expect as Record<string, unknown>).from_dict,
        doc: { ...doc, version: 1 },
      });

      expect(doc.store_id).toBe("store-001");
      expect(doc.floorplan).toEqual({ image_id: "fp_local", width_px: 1920, height_px: 1080 });
      expect(doc.track).toEqual({ path_px: f.editor.path, closed: f.editor.closed });
      for (const c of doc.cameras as Record<string, unknown>[]) {
        expect("marker_px" in c).toBe(false); // placeholder gone
        expect(typeof c.id).toBe("string");
        expect(["table", "source"]).toContain(c.role);
      }

      const blockingValid = [
        "clean-loop-full-coverage", "coverage-gap", "open-path",
        "save-warnings-red-and-self-only", "span-arc-crosses-s0",
      ];
      if (!blockingValid.includes(f.name)) return;

      const g = geom(f);
      const ids = new Set<string>();
      for (const c of doc.cameras as Record<string, unknown>[]) {
        expect(ids.has(c.id as string)).toBe(false);
        ids.add(c.id as string);
        const span = c.view_span_px as Pt[];
        expect(span).toHaveLength(2);
        for (const p of span) expect(distToPolyline(g, p)).toBeLessThan(TRACK_HIT_PX);
        const cp = c.counting_point_px as Pt;
        expect(cp).toBeTruthy();
        expect(distToPolyline(g, cp)).toBeLessThan(TRACK_HIT_PX);
        const s0 = g.nearestS(span[0]);
        const arcLen = g.forwardGap(s0, g.nearestS(span[1]));
        const off = g.forwardGap(s0, g.nearestS(cp));
        expect(off).toBeLessThanOrEqual((f.editor.closed ? arcLen : Math.abs(arcLen)) + 1e-6);
        if (c.role === "table") expect(typeof c.table_id).toBe("string");
      }
    });
  }

  it("writes test/fixtures/_generated_docs.json for check_from_dict.py", () => {
    const out = fileURLToPath(new URL("./fixtures/_generated_docs.json", import.meta.url));
    writeFileSync(out, JSON.stringify(GENERATED, null, 2) + "\n");
    expect(GENERATED.length).toBe(MAPS.length);
  });
});

// ------------------------------------------- WI-8: pre-save gate rules (SFC fn not exported)
describe("WI-8 each broken fixture trips exactly the rule preSaveBlock() checks (verified on exported helpers)", () => {
  it("degenerate-2point-path: path has < 3 points", () => {
    expect(byName("degenerate-2point-path").editor.path.length).toBeLessThan(3);
  });

  it("duplicate-camera-id: two cameras share an id", () => {
    const ids = byName("duplicate-camera-id").editor.cameras.map((c) => c.id);
    expect(new Set(ids).size).toBeLessThan(ids.length);
  });

  it("camera-missing-span: a camera has no 2-point view_span_px", () => {
    const f = byName("camera-missing-span");
    expect(f.editor.cameras.some((c) => (c.view_span_px?.length ?? 0) !== 2)).toBe(true);
  });

  it("counting-point-off-path: a stored point is > TRACK_HIT_PX from the fine polyline", () => {
    const f = byName("counting-point-off-path");
    const g = geom(f);
    const cam = f.editor.cameras[0];
    expect(g.snap(cam.counting_point_px!)).toBeTruthy();
    expect(distToPolyline(g, cam.counting_point_px!)).toBeGreaterThan(TRACK_HIT_PX);
    // span points themselves are on-path -> only the counting point is the offender
    for (const p of cam.view_span_px!) expect(distToPolyline(g, p)).toBeLessThan(TRACK_HIT_PX);
  });

  it("counting-point-outside-span-arc: counting s is outside [0, arcLen]", () => {
    const f = byName("counting-point-outside-span-arc");
    const g = geom(f);
    const cam = f.editor.cameras[0];
    const s0 = g.nearestS(cam.view_span_px![0]);
    const arcLen = g.forwardGap(s0, g.nearestS(cam.view_span_px![1]));
    expect(g.forwardGap(s0, g.nearestS(cam.counting_point_px!))).toBeGreaterThan(arcLen + 1e-6);
  });

  it("table-camera-missing-table-id: a role:table camera has a blank table_id", () => {
    const f = byName("table-camera-missing-table-id");
    expect(f.editor.cameras.some((c) => c.role === "table" && !c.table_id?.trim())).toBe(true);
  });

  it("clean-loop-full-coverage: none of the above rules trip (a clean map would save)", () => {
    const f = byName("clean-loop-full-coverage");
    const g = geom(f);
    expect(f.editor.path.length).toBeGreaterThanOrEqual(3);
    const ids = f.editor.cameras.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const c of f.editor.cameras) {
      expect(c.view_span_px).toHaveLength(2);
      for (const p of c.view_span_px!) expect(distToPolyline(g, p)).toBeLessThan(TRACK_HIT_PX);
      const cp = c.counting_point_px ?? c.view_span_px![0];
      expect(distToPolyline(g, cp)).toBeLessThan(TRACK_HIT_PX);
      const s0 = g.nearestS(c.view_span_px![0]);
      const arcLen = g.forwardGap(s0, g.nearestS(c.view_span_px![1]));
      expect(g.forwardGap(s0, g.nearestS(cp))).toBeLessThanOrEqual(arcLen + 1e-6);
      if (c.role === "table") expect(c.table_id?.trim()).toBeTruthy();
    }
  });
});
