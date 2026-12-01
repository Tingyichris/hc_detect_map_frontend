<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref, watch } from "vue";
import MapCanvas from "@/components/MapCanvas.vue";
import { useMapChoice } from "@/components/dashboard/useMapChoice";
import { api } from "@/api/rest";
import { money } from "@/lib/format";
import { TrackGeometry, type Pt } from "@/lib/trackGeometry";
import { useSessionsStore } from "@/stores/sessions";
import { useTrackStore } from "@/stores/track";

const track = useTrackStore();
const sessions = useSessionsStore();
const mapChoice = useMapChoice();
const { maps, isLive } = mapChoice;
const mapRef = ref<InstanceType<typeof MapCanvas> | null>(null);
const view = reactive({ scale: 1, ox: 0, oy: 0 });
const draggingMap = ref(false);
let dragAt: { x: number; y: number } | null = null;

function canvasPoint(ev: PointerEvent | WheelEvent) {
  const canvas = mapRef.value?.canvas;
  if (!canvas) return null;
  const rect = canvas.getBoundingClientRect();
  const worldWidth = track.map?.floorplan.width_px ?? canvas.width;
  const worldHeight = track.map?.floorplan.height_px ?? canvas.height;
  const fit = Math.min(rect.width / worldWidth, rect.height / worldHeight);
  const renderedWidth = worldWidth * fit;
  const renderedHeight = worldHeight * fit;
  const offsetX = (rect.width - renderedWidth) / 2;
  const offsetY = (rect.height - renderedHeight) / 2;
  return {
    x: (ev.clientX - rect.left - offsetX) / fit,
    y: (ev.clientY - rect.top - offsetY) / fit,
    pixelsPerClient: 1 / fit,
  };
}

function startMapDrag(ev: PointerEvent) {
  if (ev.button !== 0) return;
  draggingMap.value = true;
  dragAt = { x: ev.clientX, y: ev.clientY };
  (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId);
}

function moveMap(ev: PointerEvent) {
  if (!dragAt) return;
  const point = canvasPoint(ev);
  if (!point) return;
  view.ox += (ev.clientX - dragAt.x) * point.pixelsPerClient;
  view.oy += (ev.clientY - dragAt.y) * point.pixelsPerClient;
  dragAt = { x: ev.clientX, y: ev.clientY };
}

function stopMapDrag() {
  draggingMap.value = false;
  dragAt = null;
}

function zoomMap(ev: WheelEvent) {
  const point = canvasPoint(ev);
  if (!point) return;
  const worldX = (point.x - view.ox) / view.scale;
  const worldY = (point.y - view.oy) / view.scale;
  const nextScale = Math.min(5, Math.max(0.5, view.scale * (ev.deltaY < 0 ? 1.15 : 1 / 1.15)));
  view.ox = point.x - worldX * nextScale;
  view.oy = point.y - worldY * nextScale;
  view.scale = nextScale;
}

function resetMapView() {
  view.scale = 1;
  view.ox = 0;
  view.oy = 0;
}

function clearLiveState() {
  track.resetLiveState();
}

const classColors = computed<Record<string, string>>(() =>
  Object.fromEntries(sessions.classes.map((c) => [c.name, c.color])),
);
const cameras = computed(() => {
  const map = track.map;
  const path = map?.track.path_px as Pt[] | undefined;
  const g = path && path.length > 1
    ? new TrackGeometry(path, map?.track.closed ?? true)
    : null;
  return (map?.cameras ?? []).map((c) => {
    const raw = (c.marker_px ?? c.counting_point_px) as Pt | undefined;
    return {
      id: String(c.id),
      marker_px: raw && g ? g.snap(raw).pt : raw,
      role: String(c.role ?? "table"),
      state: track.cameraStates[String(c.source_id ?? c.id)]?.state ?? "offline",
    };
  });
});
const floorplanUrl = computed(() =>
  track.map?.floorplan?.image_id ? api.floorplanFileUrl(track.map.floorplan.image_id) : null,
);

// Open-table totals come from the backend: refresh shortly after each live pickup (the server
// posts it to the backend at the same time) and every 15 s as a fallback.
const refreshOrders = () => sessions.refresh().catch(() => undefined);
let pickupRefresh: ReturnType<typeof setTimeout> | undefined;
let ordersTimer: ReturnType<typeof setInterval> | undefined;
watch(() => track.recentPickups[0], () => {
  clearTimeout(pickupRefresh);
  pickupRefresh = setTimeout(refreshOrders, 1500);
});
function closeTable(order: { table_id: string; total_plates: number; bill: number }) {
  if (!confirm(`${order.table_id} 號桌清桌？目前 ${order.total_plates} 盤、NT$ ${money.format(order.bill)}。`)) return;
  sessions.close(order.table_id).catch(error => alert(error instanceof Error ? error.message : "清桌失敗"));
}

onMounted(async () => {
  await Promise.all([mapChoice.loadMaps(), track.loadCameraStates(), sessions.refresh()]);
  track.start();
  ordersTimer = setInterval(refreshOrders, 15000);
  window.addEventListener("resize", resetMapView);
});
onUnmounted(() => {
  track.stop();
  clearTimeout(pickupRefresh);
  clearInterval(ordersTimer);
  window.removeEventListener("resize", resetMapView);
});
</script>

<template>
  <div class="dash">
    <section class="main-column">
      <div class="map-card">
        <div class="card-title">
        <div>
        <h2>盤子位置</h2>
        <p v-if="isLive">位置為鏡頭事件之間的動態估算</p>
        <p v-else class="not-live">這張地圖沒有啟用，即時盤子只會顯示在使用中的地圖上。</p>
        </div>
        <div class="map-tools">
        <select v-if="maps.length > 1" :value="mapChoice.chosen.value?.map_id" aria-label="顯示的地圖"
          @change="mapChoice.show(($event.target as HTMLSelectElement).value)">
          <option v-for="map in maps" :key="map.map_id" :value="map.map_id">
            {{ map.map_name || "未命名地圖" }}{{ map.active ? "（使用中）" : "" }}
          </option>
        </select>
        <button class="clear-live" title="清空伺服器上目前追蹤中的所有盤子" @click="clearLiveState">一鍵清空</button>
        </div>
        </div>
        <div
          class="map-stage"
          :class="{ dragging: draggingMap }"
          @pointerdown="startMapDrag"
          @pointermove="moveMap"
          @pointerup="stopMapDrag"
          @pointercancel="stopMapDrag"
          @lostpointercapture="stopMapDrag"
          @wheel.prevent="zoomMap"
          @dblclick="resetMapView"
        >
        <MapCanvas
          ref="mapRef"
          :image-url="floorplanUrl"
          :path="(track.map?.track.path_px as [number, number][]) ?? []"
          :closed="track.map?.track.closed ?? true"
          :cameras="cameras"
          :plates="isLive ? track.plates : []"
          :class-colors="classColors"
          :view="view"
          :canvas-width="track.map?.floorplan.width_px"
          :canvas-height="track.map?.floorplan.height_px"
          :max-render-pixels="2_000_000"
          :point-scale="track.map?._editor?.point_scale ?? 1"
          :speed-mm-per-second="track.map?.track.belt_speed_mm_s"
          show-segment-lengths
        />
        </div>
      </div>
    </section>

    <aside>
      <div class="summary">
        <div class="metric primary"><small>軌道上的盤子</small><strong>{{ track.countTotal }}</strong></div>
        <div class="metric">
        <small>預估繞行時間</small>
        <strong>{{ track.loopSecondsEst || "—" }}<em v-if="track.loopSecondsEst"> 秒</em>
        </strong>
        </div>
        <div class="metric">
        <small>系統狀態</small>
        <strong :class="{ warn: track.integrity !== 'ok' }">{{ track.integrity === "ok" ? "正常" : "估算中" }}</strong>
        </div>
      </div>
      <section class="side-card"><h3>盤色統計</h3><ul class="legend">
        <li v-for="(n, k) in track.countByClass" :key="k">
        <i :style="{ background: classColors[k] }"/>
        <span>{{ k }}</span>
        <strong>{{ n }}</strong>
        </li>
        <li v-if="!Object.keys(track.countByClass).length" class="empty">目前沒有盤子</li>
      </ul></section>
      <section class="side-card"><h3>已開桌（{{ sessions.open.length }}）</h3><ul class="tables">
        <li v-for="order in sessions.open" :key="order.id">
        <strong>{{ order.table_id }} 號桌</strong>
        <span class="plates">{{ order.total_plates }} 盤</span>
        <span class="bill">NT$ {{ money.format(order.bill) }}</span>
        <button @click="closeTable(order)">清桌</button>
        </li>
        <li v-if="!sessions.open.length" class="empty">目前沒有開啟的桌次</li>
      </ul></section>
    </aside>
  </div>
</template>

<style scoped>
.dash {
  height: 100%;
  width: 100%;
  display: grid;
  grid-template-columns: 270px minmax(0, 1fr);
  gap: 20px;
  overflow: hidden;
}
.main-column { min-width: 0; min-height: 0; order: 2; overflow: hidden; }
.summary { display: grid; gap: 10px; }
.metric, .map-card, .side-card {
  background: #fff;
  border: 1px solid #e0e8e5;
  border-radius: 14px;
  box-shadow: 0 5px 18px rgba(32, 63, 55, .045);
}
.metric { padding: 16px 18px; display: flex; flex-direction: column; gap: 4px; }
.metric small {
  color: #74817d;
}
.metric strong {
  font-size: 23px;
  color: #29443d;
}
.metric.primary strong {
  color: #13705c;
}
.metric em {
  font-size: 13px;
  font-style: normal;
  font-weight: 500;
}
.metric .warn {
  color: #b17b15;
}
.map-card {
  height: 100%;
  min-height: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.map-card :deep(.map-canvas) {
  flex: none;
  width: 100%;
  height: auto;
  min-height: 0;
  border-width: 1px 0 0;
  border-radius: 0;
  object-fit: contain;
}
.card-title {
  flex: none;
  display: flex;
  justify-content: space-between;
  padding: 18px;
}
.card-title h2 {
  margin: 0;
  font-size: 17px;
}
.card-title p {
  margin: 4px 0 0;
  color: #7c8985;
  font-size: 12px;
}
.card-title .not-live {
  color: #a5622a;
}
.map-tools {
  display: flex;
  align-items: center;
  gap: 8px;
}
.map-tools select {
  padding: 7px 10px;
  border: 1px solid #cbd9d4;
  border-radius: 7px;
  background: #fff;
  color: #24312e;
}
aside {
  order: 1;
  display: flex;
  flex-direction: column;
  gap: 12px;
  overflow-y: scroll;
  padding-right: 8px;
  scrollbar-gutter: stable;
  scrollbar-width: thin;
  scrollbar-color: #8db5aa #edf3f1;
}
.side-card {
  padding: 16px;
}
.side-card h3 {
  margin: 0 0 12px;
  font-size: 14px;
  color: #39534c;
}
aside::-webkit-scrollbar {
  width: 10px;
}
aside::-webkit-scrollbar-track {
  background: #edf3f1;
  border-radius: 10px;
}
aside::-webkit-scrollbar-thumb {
  background: #8db5aa;
  border: 2px solid #edf3f1;
  border-radius: 10px;
}
ul {
  list-style: none;
  padding: 0;
  margin: 0;
}
.legend li, .tables li {
  min-height: 38px;
  display: flex;
  align-items: center;
  gap: 9px;
  border-top: 1px solid #edf1f0;
  font-size: 13px;
}
.legend li:first-child, .tables li:first-child {
  border-top: 0;
}
.legend i {
  width: 11px;
  height: 11px;
  border-radius: 50%;
  background: #a5afac;
}
.legend span {
  flex: 1;
}
.legend strong {
  font-size: 15px;
}
.tables strong {
  flex: 1;
}
.tables .plates {
  color: #66736f;
  font-variant-numeric: tabular-nums;
}
.tables .bill {
  min-width: 72px;
  text-align: right;
  color: #146c59;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
button {
  background: #eef7f4;
  color: #176653;
  border: 0;
  border-radius: 7px;
  padding: 5px 9px;
  cursor: pointer;
}
button:hover {
  background: #dff0eb;
}
.empty {
  color: #98a29f;
  font-size: 12px;
}
.clear-live { align-self: center; padding: 8px 13px; background: #fff1f0; color: #b4473f; border: 1px solid #efc5c1; }
.clear-live:hover { background: #ffe4e1; }
.map-stage {
  flex: 1;
  min-height: 0;
  width: 100%;
  overflow-x: hidden;
  overflow-y: auto;
  scrollbar-gutter: stable;
  cursor: grab;
  touch-action: none;
  user-select: none;
}
.map-stage.dragging { cursor: grabbing; }
.map-stage :deep(.map-canvas) {
  display: block;
  width: 100%;
  height: auto;
  min-height: 0;
  max-height: none;
  object-fit: contain;
}
@media (max-width: 950px) {
  .dash {
    height: auto;
    grid-template-columns: 1fr;
    overflow: visible;
  }
  .main-column {
    order: 1;
    overflow: visible;
  }
  aside {
    order: 2;
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    overflow: visible;
  }
  .summary {
    grid-column: 1 / -1;
    grid-template-columns: repeat(3, 1fr);
  }
}
@media (max-width: 650px) { .summary, aside { grid-template-columns: 1fr; } }
</style>
