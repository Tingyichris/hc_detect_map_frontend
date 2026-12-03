<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { TrackGeometry } from "@/lib/trackGeometry";
import { drawCameraLabels } from "@/lib/cameraLabels";
import {
  drawCameraSpans,
  drawCameras,
  drawControlPolygon,
  drawCoverage,
  drawDirection,
  drawHoverSegment,
  drawPlates,
  drawSegmentLengths,
  drawTrack,
  drawVertices,
  type MapCanvasProps,
} from "@/lib/mapCanvasDraw";

// Shared canvas: floor-plan image + track path + camera markers + live plate dots.
// The editor extends this with click handling; the dashboard uses it read-only.
// The individual layers are drawn by lib/mapCanvasDraw.ts.
const props = defineProps<MapCanvasProps>();

const canvas = ref<HTMLCanvasElement | null>(null);
const img = ref<HTMLImageElement | null>(null);
const geom = computed(() => new TrackGeometry(props.path, props.closed && !props.drawing));
const editPath = computed(() => props.controlPath ?? props.path);
const animatedPositions = new Map<
  string,
  { start: number; current: number; target: number; started: number }
>();
const staticLayer = document.createElement("canvas");
let staticLayerDirty = true;
let animationFrame = 0;
let animateUntil = 0;

function requestDraw() {
  if (!animationFrame) animationFrame = requestAnimationFrame(renderFrame);
}

function worldSize() {
  return {
    width: Math.max(1, props.canvasWidth ?? img.value?.naturalWidth ?? 1280),
    height: Math.max(1, props.canvasHeight ?? img.value?.naturalHeight ?? 720),
  };
}

function renderSize() {
  const world = worldSize();
  const cap = props.maxRenderPixels;
  if (!cap || world.width * world.height <= cap) return world;
  const scale = Math.sqrt(cap / (world.width * world.height));
  return {
    width: Math.max(1, Math.round(world.width * scale)),
    height: Math.max(1, Math.round(world.height * scale)),
  };
}

function resizeCanvas() {
  const c = canvas.value;
  if (!c) return;
  const size = renderSize();
  if (c.width === size.width && c.height === size.height) return;
  c.width = size.width;
  c.height = size.height;
  staticLayerDirty = true;
}

function setWorldTransform(ctx: CanvasRenderingContext2D) {
  const world = worldSize();
  const c = canvas.value!;
  const v = props.view ?? { scale: 1, ox: 0, oy: 0 };
  const sx = c.width / world.width;
  const sy = c.height / world.height;
  ctx.setTransform(sx * v.scale, 0, 0, sy * v.scale, sx * v.ox, sy * v.oy);
}

// Static layers (floor plan, track, cameras) are cached in `staticLayer` on the read-only
// dashboard; only the animated plates are redrawn each frame.
function drawStatic(ctx: CanvasRenderingContext2D, c: HTMLCanvasElement, scale: number) {
  const g = geom.value;
  const controls = editPath.value;
  const hasTrack = props.path.length > 1;
  // background is painted in identity space so panned-out areas stay filled
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = "#f8faf9";
  ctx.fillRect(0, 0, c.width, c.height);
  setWorldTransform(ctx);
  if (img.value) {
    const world = worldSize();
    ctx.save();
    ctx.globalAlpha = props.imageOpacity ?? 1;
    ctx.drawImage(img.value, 0, 0, world.width, world.height);
    ctx.restore();
  }
  for (const geometry of otherGeometry.value) {
    ctx.save();
    ctx.globalAlpha = 0.45;
    drawTrack(ctx, geometry, scale);
    ctx.restore();
  }
  if (!props.drawing) {
    drawControlPolygon(ctx, props, controls, scale);
    if (hasTrack) drawTrack(ctx, g, scale);
  }
  if (props.coverage && hasTrack) drawCoverage(ctx, g, props.cameras, scale);
  if (props.showDirection && hasTrack) drawDirection(ctx, g, scale);
  if (props.showSegmentLengths && hasTrack && props.cameras.length > 1) drawSegmentLengths(ctx, g, props, scale);
  if (hasTrack) drawCameraSpans(ctx, g, props, scale);
  drawCameras(ctx, props, scale);
  if (props.outerLabels) drawCameraLabels(ctx, g, props.path, props.cameras, scale);
}

const otherGeometry = computed(() => (props.otherTracks ?? [])
  .filter(track => track.path_px.length >= 2)
  .map(track => new TrackGeometry(track.path_px, track.closed)));

function draw() {
  const c = canvas.value;
  if (!c) return;
  const ctx = c.getContext("2d");
  if (!ctx) return;
  const scale = props.pointScale ?? 1;
  const useStaticLayer = !props.showVertices && !props.drawing && !props.coverage;
  const cached = !staticLayerDirty && staticLayer.width === c.width && staticLayer.height === c.height;
  if (useStaticLayer && cached) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.drawImage(staticLayer, 0, 0);
    setWorldTransform(ctx);
  } else {
    drawStatic(ctx, c, scale);
    if (useStaticLayer) {
      staticLayer.width = c.width;
      staticLayer.height = c.height;
      staticLayer.getContext("2d")?.drawImage(c, 0, 0);
      staticLayerDirty = false;
    }
  }
  drawPlates(ctx, geom.value, props, (plate) => animatedPositions.get(plate.gid)?.current ?? plate.s, scale);
  if (props.hoverSeg) drawHoverSegment(ctx, props.hoverSeg, scale);
  if (props.showVertices) drawVertices(ctx, props, editPath.value, scale);
}

onMounted(() => {
  watch(
    () => props.plates,
    (plates) => {
      const now = performance.now();
      const live = new Set(plates.map((plate) => plate.gid));
      for (const gid of animatedPositions.keys()) {
        if (!live.has(gid)) animatedPositions.delete(gid);
      }
      for (const plate of plates) {
        const prior = animatedPositions.get(plate.gid);
        animatedPositions.set(plate.gid, {
          start: prior?.current ?? plate.s,
          current: prior?.current ?? plate.s,
          target: plate.s,
          started: now,
        });
      }
      animateUntil = plates.length ? now + 140 : 0;
      requestDraw();
    },
    { deep: true, immediate: true },
  );

});

function renderFrame(now: number) {
    animationFrame = 0;
    for (const position of animatedPositions.values()) {
      const t = Math.min(1, Math.max(0, (now - position.started) / 140));
      const eased = t * (2 - t);
      const gap = (position.target - position.start + 1) % 1;
      // A large forward gap is usually a stale/corrected snapshot, not a plate
      // that travelled most of the loop between two websocket frames. Snap to
      // the authoritative Fusion position instead of animating a false lap.
      if (gap > 0.25) {
        position.current = position.target;
      } else {
        position.current = (position.start + gap * eased) % 1;
      }
    }
    draw();
    if (now < animateUntil) requestDraw();
}

onMounted(() => {
  watch(
    () => props.imageUrl,
    (url, _, onCleanup) => {
      staticLayerDirty = true;
      if (!url) {
        img.value = null;
        requestDraw();
        return;
      }
      const el = new Image();
      el.onload = () => {
        img.value = el;
        resizeCanvas();
        staticLayerDirty = true;
        requestDraw();
      };
      onCleanup(() => { el.onload = null; });
      el.src = url;
    },
    { immediate: true },
  );
  watch(
    () => [
      props.path,
      props.closed,
      props.controlPath,
      props.classColors,
      props.cameras,
      props.showVertices,
      props.selectedVertex,
      props.selectedCameraId,
      props.hoverVertex,
      props.hoverCameraId,
      props.hoverSeg,
      props.hideIds,
      props.showTableIds,
      props.outerLabels,
      props.imageOpacity,
      props.showDirection,
      props.drawing,
      props.rubber,
      props.otherTracks,
      props.snapClose,
      props.coverage,
      props.showSegmentLengths,
      props.speedMmPerSecond,
      props.canvasWidth,
      props.canvasHeight,
      props.maxRenderPixels,
      props.pointScale,
      props.view,
    ],
    () => {
      staticLayerDirty = true;
      requestDraw();
    },
    { deep: true },
  );
  watch(
    () => [props.canvasWidth, props.canvasHeight, props.maxRenderPixels],
    () => {
      if (!canvas.value) return;
      resizeCanvas();
      staticLayerDirty = true;
      requestDraw();
    },
  );
  resizeCanvas();
  requestDraw();
});

onUnmounted(() => cancelAnimationFrame(animationFrame));

defineExpose({ canvas, geom });
</script>

<template>
  <canvas ref="canvas" width="1280" height="720" class="map-canvas" />
</template>

<style scoped>
.map-canvas {
  box-sizing: border-box;
  width: 100%;
  height: auto;
  background: #f8faf9;
  border: 1px solid #e3ebe8;
  border-radius: 10px;
}
</style>
