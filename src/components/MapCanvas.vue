<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { TrackGeometry, type Pt } from "@/lib/trackGeometry";

// Shared canvas: floor-plan image + track path + camera markers + live plate dots.
// The editor extends this with click handling; the dashboard uses it read-only.
const props = defineProps<{
  imageUrl: string | null;
  path: Pt[];
  closed: boolean;
  cameras: Array<{ id: string; marker_px?: Pt; role?: string; state?: string }>;
  plates: Array<{ gid: string; s: number; class: string; status: string }>;
  classColors: Record<string, string>;
}>();

const canvas = ref<HTMLCanvasElement | null>(null);
const img = ref<HTMLImageElement | null>(null);
const geom = computed(() => new TrackGeometry(props.path, props.closed));

function draw() {
  const c = canvas.value;
  if (!c) return;
  const ctx = c.getContext("2d");
  if (!ctx) return;
  ctx.clearRect(0, 0, c.width, c.height);

  if (img.value) ctx.drawImage(img.value, 0, 0, c.width, c.height);
  else {
    ctx.fillStyle = "#12151c";
    ctx.fillRect(0, 0, c.width, c.height);
  }

  // track path
  if (props.path.length > 1) {
    ctx.beginPath();
    const g = geom.value;
    ctx.moveTo(g.fine[0][0], g.fine[0][1]);
    for (const [x, y] of g.fine) ctx.lineTo(x, y);
    ctx.strokeStyle = "#3a4152";
    ctx.lineWidth = 10;
    ctx.stroke();
  }

  // cameras
  for (const cam of props.cameras) {
    const p = cam.marker_px;
    if (!p) continue;
    ctx.beginPath();
    ctx.arc(p[0], p[1], 9, 0, Math.PI * 2);
    ctx.fillStyle =
      cam.state === "online" ? "#4fd1c5" : cam.state === "degraded" ? "#f6c453" : "#e06c75";
    ctx.fill();
    ctx.fillStyle = "#cfd6e4";
    ctx.font = "11px system-ui";
    ctx.fillText(cam.id, p[0] + 12, p[1] + 4);
  }

  // plates
  for (const pl of props.plates) {
    const [x, y] = geom.value.pointAt(pl.s);
    ctx.beginPath();
    ctx.arc(x, y, 6, 0, Math.PI * 2);
    ctx.fillStyle = props.classColors[pl.class] ?? "#8892a6";
    ctx.globalAlpha = pl.status === "predicted" ? 0.45 : 1;
    ctx.fill();
    ctx.globalAlpha = 1;
  }
}

onMounted(() => {
  watch(
    () => props.imageUrl,
    (url) => {
      if (!url) {
        img.value = null;
        draw();
        return;
      }
      const el = new Image();
      el.onload = () => {
        img.value = el;
        if (canvas.value) {
          canvas.value.width = el.naturalWidth;
          canvas.value.height = el.naturalHeight;
        }
        draw();
      };
      el.src = url;
    },
    { immediate: true },
  );
  watch(() => [props.path, props.plates, props.cameras], draw, { deep: true });
});

defineExpose({ canvas, geom });
</script>

<template>
  <canvas ref="canvas" width="1280" height="720" class="map-canvas" />
</template>

<style scoped>
.map-canvas {
  width: 100%;
  height: auto;
  background: #12151c;
  border: 1px solid #262a34;
  border-radius: 8px;
}
</style>
