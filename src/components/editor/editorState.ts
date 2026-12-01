// All reactive state of the map editor, shared by the editor composables.
import { computed, reactive, ref, watch } from "vue";
import type MapCanvas from "@/components/MapCanvas.vue";
import type { CameraInfo, MapSummary } from "@/api/rest";
import { TrackGeometry, type Pt } from "@/lib/trackGeometry";
import { buildArcs, coverAt } from "@/lib/coverage";
import type { Cam, PickMode, Snapshot, Tool } from "./editorTypes";

export function createEditorState() {
  const imageUrl = ref<string | null>(null);
  const floorplanId = ref("fp_dev");
  const maps = ref<MapSummary[]>([]);
  const selectedVersion = ref<number | null>(null);
  const loadedVersion = ref<number | null>(null);
  const path = ref<Pt[]>([]);
  const tool = ref<Tool>("draw");
  // Operator-authored anchors; saved as-is as track.path_px (the drawn straight-line track).
  const renderPath = computed(() => path.value);
  const canvasPath = computed(() => (tool.value === "draw" ? path.value : renderPath.value));
  const closed = ref(true);
  const floorplanWidth = ref(1920);
  const floorplanHeight = ref(1080);
  const beltSpeedMmS = ref<number | undefined>();
  const pointScale = ref(1);
  const cameras = ref<Cam[]>([]);
  const cameraSources = ref<CameraInfo[]>([]);
  const hideIds = ref(false);
  const showSegmentLengths = ref(true);
  const showTableIds = ref(true);
  const imageOpacity = ref(1);
  const showDirection = ref(true);
  const coverageOn = ref(false);
  const mapRef = ref<InstanceType<typeof MapCanvas> | null>(null);
  const classColors = computed<Record<string, string>>(() => ({}));

  const selVertex = ref<number | null>(null);
  const selCam = ref<string | null>(null);
  const hoverVertex = ref<number | null>(null);
  const hoverCam = ref<string | null>(null);
  const hoverSeg = ref<Pt | null>(null);
  const rubber = ref<Pt | null>(null);
  const snapClose = ref(false);
  const trackMiss = ref(false); // brief "click landed off the track" hint in the span sub-mode

  const view = reactive({ scale: 1, ox: 0, oy: 0 });
  const panHeld = ref(false);
  const undoStack = ref<Snapshot[]>([]);
  const redoStack = ref<Snapshot[]>([]);

  const dupIds = computed(() => {
    const seen = new Set<string>();
    const dup = new Set<string>();
    for (const c of cameras.value) {
      if (seen.has(c.id)) dup.add(c.id);
      seen.add(c.id);
    }
    return dup;
  });

  // geometry + view_span arcs, shared by the coverage overlay and the save warnings
  const coverageModel = computed(() => {
    if (renderPath.value.length < 2) return null;
    const g = new TrackGeometry(renderPath.value, closed.value);
    return { g, arcs: buildArcs(g, cameras.value) };
  });
  const coverageStats = computed(() => {
    const out = { red: 0, yellow: 0, green: 0, total: 0 };
    const m = coverageModel.value;
    if (!m || !m.arcs.length) return out;
    const { g, arcs } = m;
    const L = g.lengthPx;
    for (let i = 1; i < g.fine.length; i++) {
      const segLen = g.cum[i] - g.cum[i - 1];
      const sMid = (g.cum[i - 1] + g.cum[i]) / 2 / L;
      const n = coverAt(g, arcs, sMid);
      out.total += segLen;
      if (n === 0) out.red += segLen;
      else if (n === 1) out.yellow += segLen;
      else out.green += segLen;
    }
    return out;
  });
  const pct = (v: number) =>
    coverageStats.value.total ? Math.round((v / coverageStats.value.total) * 100) : 0;

  const selCamObj = computed(() => cameras.value.find((c) => c.id === selCam.value) ?? null);
  const zoneCount = computed(() => selCamObj.value?.pickup_zone_px?.length ?? 0);
  const pickMode = ref<PickMode>("span");
  const toolPickMode = (): PickMode => (tool.value === "zone" ? "zone" : tool.value === "turn" ? "turn" : "span");
  watch([selCam, tool], () => (pickMode.value = toolPickMode()));

  return {
    imageUrl, floorplanId, maps, selectedVersion, loadedVersion, path, tool, renderPath, canvasPath,
    closed, floorplanWidth, floorplanHeight, beltSpeedMmS, pointScale, cameras, cameraSources,
    hideIds, showSegmentLengths, showTableIds, imageOpacity, showDirection, coverageOn, mapRef, classColors, selVertex, selCam,
    hoverVertex, hoverCam, hoverSeg, rubber, snapClose, trackMiss, view, panHeld, undoStack,
    redoStack, dupIds, coverageModel, coverageStats, pct, selCamObj, zoneCount, pickMode,
  };
}

export type EditorState = ReturnType<typeof createEditorState>;
