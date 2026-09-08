<script setup lang="ts">
import { computed, ref } from "vue";
import MapCanvas from "@/components/MapCanvas.vue";
import { api } from "@/api/rest";

// Minimal working editor: load an image, click to trace the track path, click to drop
// cameras. Camera view-span / counting-point picking and the green/yellow/red coverage
// overlay are TODO (see docs/map-schema.md "Editor validation").
type Pt = [number, number];

const imageUrl = ref<string | null>(null);
const path = ref<Pt[]>([]);
const closed = ref(true);
const cameras = ref<Array<{ id: string; marker_px: Pt; role: string }>>([]);
const mode = ref<"path" | "camera">("path");
const mapRef = ref<InstanceType<typeof MapCanvas> | null>(null);
const classColors = computed<Record<string, string>>(() => ({}));

function onFile(e: Event) {
  const f = (e.target as HTMLInputElement).files?.[0];
  if (f) imageUrl.value = URL.createObjectURL(f);
}

function onClick(ev: MouseEvent) {
  const c = mapRef.value?.canvas as HTMLCanvasElement | undefined;
  if (!c) return;
  const r = c.getBoundingClientRect();
  const p: Pt = [((ev.clientX - r.left) / r.width) * c.width, ((ev.clientY - r.top) / r.height) * c.height];
  if (mode.value === "path") path.value = [...path.value, p];
  else {
    const id = prompt("camera_id (需與 Pi 的 MQTT camera_id 一致)");
    if (id) cameras.value = [...cameras.value, { id, marker_px: p, role: "table" }];
  }
}

async function save() {
  const doc = {
    store_id: "store-001",
    floorplan: { image_id: "fp_local", width_px: 1920, height_px: 1080 },
    track: { path_px: path.value, closed: closed.value },
    cameras: cameras.value.map((c) => ({
      id: c.id,
      role: c.role,
      marker_px: c.marker_px,
      counting_point_px: c.marker_px, // TODO pick a real point on the path
      view_span_px: [path.value[0] ?? c.marker_px, path.value.at(-1) ?? c.marker_px], // TODO
    })),
  };
  const { version } = await api.saveMap(doc);
  if (confirm(`已存為 v${version}。要立即啟用嗎?(會通知 fusion server 重載)`)) {
    await api.activateMap(version);
  }
}
</script>

<template>
  <div class="editor">
    <div class="toolbar">
      <input type="file" accept="image/*" @change="onFile" />
      <label><input v-model="mode" type="radio" value="path" /> 畫軌道</label>
      <label><input v-model="mode" type="radio" value="camera" /> 放鏡頭</label>
      <label><input v-model="closed" type="checkbox" /> 封閉環</label>
      <button @click="path = []">清除路徑</button>
      <button @click="save">儲存地圖</button>
      <span class="hint">點 {{ path.length }} 個路徑點 · {{ cameras.length }} 台鏡頭</span>
    </div>
    <div @click="onClick">
      <MapCanvas
        ref="mapRef"
        :image-url="imageUrl"
        :path="path"
        :closed="closed"
        :cameras="cameras"
        :plates="[]"
        :class-colors="classColors"
      />
    </div>
  </div>
</template>

<style scoped>
.toolbar { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; margin-bottom: 12px; font-size: 13px; }
.hint { color: #9aa4b2; }
button { background: #2b3040; color: #e7e9ee; border: 1px solid #3a4152; border-radius: 5px; padding: 3px 10px; cursor: pointer; }
</style>
