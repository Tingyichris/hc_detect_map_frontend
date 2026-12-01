<script setup lang="ts">
// One legend picture, drawn with the map's own drawing functions on a tiny straight track,
// so the legend always looks exactly like the dashboard and the editor.
import { onMounted, ref } from "vue";
import {
  drawCameraSpans, drawCameras, drawControlPolygon, drawCoverage, drawDirection, drawRubberBand,
  drawSegmentLengths, drawSushiPlate, drawTrack, type CanvasCamera, type MapCanvasProps,
} from "@/lib/mapCanvasDraw";
import { TrackGeometry, type Pt } from "@/lib/trackGeometry";
import type { SwatchKind } from "./legendContent";

const props = defineProps<{ kind: SwatchKind }>();
const canvas = ref<HTMLCanvasElement | null>(null);
const WIDTH = 170;
const HEIGHT = 48;
const Y = 26;

/** A straight track with a point every 4 px, so per-segment overlays have detail. */
const line = (x0: number, x1: number): Pt[] =>
  Array.from({ length: Math.floor((x1 - x0) / 4) + 1 }, (_, i) => [x0 + i * 4, Y] as Pt);
const camera = (id: string, x: number, extra: Partial<CanvasCamera> = {}): CanvasCamera =>
  ({ id, marker_px: [x, Y], ...extra });
const base = (extra: Partial<MapCanvasProps> = {}): MapCanvasProps =>
  ({ imageUrl: null, path: [], closed: false, cameras: [], plates: [], classColors: {}, ...extra });

function draw(ctx: CanvasRenderingContext2D) {
  const track = new TrackGeometry(line(6, WIDTH - 6), false);
  const k = props.kind;
  if (k.startsWith("plate-")) {
    drawTrack(ctx, track, 1);
    drawSushiPlate(ctx, [40, Y], "p_000012", "#f28c28", 1, k === "plate-predicted", k === "plate-suspected");
  } else if (k.startsWith("camera-") || k === "table-tag") {
    drawTrack(ctx, track, 1);
    const state = { "camera-online": "online", "camera-degraded": "degraded", "camera-offline": "offline" }[k as string];
    const cam = camera("cam-1", 40, { state, table_id: k === "table-tag" ? "5" : undefined });
    drawCameras(ctx, base({ cameras: [cam], showTableIds: true }), 1);
  } else if (k === "track") drawTrack(ctx, track, 1);
  else if (k === "other-track") {
    ctx.globalAlpha = 0.45;
    drawTrack(ctx, track, 1);
  } else if (k === "direction") {
    drawTrack(ctx, track, 1);
    drawDirection(ctx, track, 0.5);
  } else if (k === "segment-length") {
    drawTrack(ctx, track, 1);
    drawSegmentLengths(ctx, track, base({ cameras: [camera("cam-1", 8), camera("cam-2", WIDTH - 8)] }), 0.8);
  } else if (k === "span-confirmed" || k === "span-auto") {
    drawTrack(ctx, track, 1);
    const cam = camera("cam-1", 24, {
      view_span_px: [[24, Y], [WIDTH - 24, Y]], counting_point_px: [24, Y], span_auto: k === "span-auto",
    });
    drawCameraSpans(ctx, track, base({ cameras: [cam], hideIds: true }), 1);
  } else if (k === "control-polygon") {
    drawControlPolygon(ctx, base({ showVertices: true }), [[10, 38], [85, 12], [WIDTH - 10, 38]], 1);
  } else if (k === "rubber-band") {
    drawRubberBand(ctx, base({ drawing: true, rubber: [WIDTH - 12, 14] }), [[12, 38]], 1);
  } else if (k === "coverage") {
    drawTrack(ctx, track, 1);
    drawCoverage(ctx, track, [
      camera("a", 30, { view_span_px: [[30, Y], [110, Y]] }),
      camera("b", 70, { view_span_px: [[70, Y], [150, Y]] }),
    ], 1);
  } else {
    drawTrack(ctx, track, 1);
    drawCameras(ctx, base({ cameras: [camera("cam-1", 40)], coverage: true, hideIds: true }), 1);
  }
}

onMounted(() => {
  const el = canvas.value;
  const ctx = el?.getContext("2d");
  if (!el || !ctx) return;
  const ratio = window.devicePixelRatio || 1;
  el.width = WIDTH * ratio;
  el.height = HEIGHT * ratio;
  ctx.scale(ratio, ratio);
  draw(ctx);
});
</script>

<template>
  <canvas ref="canvas" class="swatch" :style="{ width: `${WIDTH}px`, height: `${HEIGHT}px` }" aria-hidden="true" />
</template>

<style scoped>
.swatch { display: block; background: #f8faf9; border: 1px solid #e4ebe8; border-radius: 6px; }
</style>
