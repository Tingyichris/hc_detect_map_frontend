<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { api, type CameraInfo } from "@/api/rest";
import { connectLiveFeed, type LiveConnection } from "@/api/ws";

type Pt = [number, number];
const cameras = ref<CameraInfo[]>([]);
const selected = ref("");
const points = ref<Pt[]>([]);
const imageUrl = ref("");
const message = ref("");
const imageZoom = ref(1);
const active = computed(() => cameras.value.find((c) => c.source_id === selected.value));
const onlineCount = computed(() => cameras.value.filter((c) => c.state === "online").length);
const sortedCameras = computed(() => [...cameras.value].sort((a, b) => {
  const onlineDiff = Number(b.state === "online") - Number(a.state === "online");
  return onlineDiff || a.source_id.localeCompare(b.source_id, undefined, { numeric: true });
}));
let loadSequence = 0;
let snapshotSequence = 0;
let cameraPoll: ReturnType<typeof setInterval> | null = null;
let liveConnection: LiveConnection | null = null;

function releaseImage() {
  if (imageUrl.value) URL.revokeObjectURL(imageUrl.value);
  imageUrl.value = "";
}

function zoomImage(ev: WheelEvent) {
  ev.preventDefault();
  imageZoom.value = Math.min(3, Math.max(0.5, imageZoom.value * (ev.deltaY < 0 ? 1.1 : 1 / 1.1)));
}

async function loadSnapshotAfterRequest(sourceId: string): Promise<Blob | null> {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    try {
      return await api.cameraSnapshot(sourceId);
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
  return null;
}

async function waitForFreshSnapshot(sourceId: string, previousUpdatedAt: string | null) {
  const previous = previousUpdatedAt ? Date.parse(previousUpdatedAt) : 0;
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const current = (await api.cameras()).find((item) => item.source_id === sourceId);
    const updated = current?.snapshot_updated_at ? Date.parse(current.snapshot_updated_at) : 0;
    if (updated > previous) return loadSnapshotAfterRequest(sourceId);
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  return null;
}

async function loadCamera() {
  if (!selected.value) return;
  const sequence = ++loadSequence;
  const camera = active.value;
  const previousSnapshotUpdatedAt = camera?.snapshot_updated_at ?? null;
  message.value = "載入中…";
  if (camera?.state === "online") {
    message.value = "正在向鏡頭要求快照…";
    await api.requestCameraSnapshot(selected.value).catch(() => undefined);
  }
  // A failed request must never leave the previous camera's image or AOI on screen.
  releaseImage();
  imageZoom.value = 1;
  points.value = [];
  const [imageResult, aoiResult] = await Promise.allSettled([
    camera?.state === "online"
      ? waitForFreshSnapshot(selected.value, previousSnapshotUpdatedAt)
      : Promise.resolve(null),
    api.cameraAoi(selected.value),
  ]);
  if (sequence !== loadSequence) return;
  if (imageResult.status === "fulfilled" && imageResult.value) {
    imageUrl.value = URL.createObjectURL(imageResult.value);
  }
  if (aoiResult.status === "fulfilled") {
    points.value = (aoiResult.value.points ?? []).map((p) => [p[0], p[1]] as Pt);
  }
  if (camera?.state !== "online") message.value = "此鏡頭的 MQTT 連線已離線";
  else if (imageResult.status === "fulfilled" && !imageResult.value) {
    message.value = "鏡頭回應逾時，尚未收到即時快照";
  }
  else if (imageResult.status === "rejected") message.value = "即時快照載入失敗";
  else if (aoiResult.status === "rejected") message.value = "AOI 載入失敗";
  else message.value = "";
}

async function refreshCameras(selectFirst = false) {
  cameras.value = await api.cameras();
  if (!cameras.value.length) {
    selected.value = "";
    loadSequence++;
    snapshotSequence++;
    points.value = [];
    releaseImage();
    message.value = "尚未收到任何樹莓派 MQTT 註冊資訊";
    return;
  }
  if (selectFirst || !cameras.value.some((c) => c.source_id === selected.value)) {
    const preferred = sortedCameras.value.find((c) => c.state === "online" && c.snapshot_url)
      ?? sortedCameras.value.find((c) => c.state === "online")
      ?? sortedCameras.value[0];
    selected.value = preferred?.source_id ?? "";
  }
}

function lastSeenText(camera: CameraInfo) {
  if (camera.last_seen_age_s < 2) return "MQTT 狀態剛更新";
  return `MQTT 狀態於 ${Math.round(camera.last_seen_age_s)} 秒前更新`;
}

function canvasPoint(ev: PointerEvent): Pt {
  const target = ev.currentTarget as SVGElement;
  const svg = target instanceof SVGSVGElement ? target : target.ownerSVGElement!;
  const rect = svg.getBoundingClientRect();
  return [Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width)),
          Math.max(0, Math.min(1, (ev.clientY - rect.top) / rect.height))];
}
function addPoint(ev: PointerEvent) {
  if (points.value.length < 4) points.value.push(canvasPoint(ev));
}
function movePoint(index: number, ev: PointerEvent) {
  ev.stopPropagation();
  (ev.currentTarget as SVGCircleElement).setPointerCapture(ev.pointerId);
  points.value[index] = canvasPoint(ev);
}
async function save() {
  if (points.value.length !== 4) return;
  await api.saveCameraAoi(selected.value, points.value);
  if (active.value) active.value.has_aoi = true;
  message.value = "AOI 已儲存並同步給樹莓派";
}
watch(selected, () => loadCamera().catch((e) => (message.value = String(e))));
onMounted(async () => {
  await refreshCameras(true);
  liveConnection = connectLiveFeed((event) => {
    if (event.type !== "camera_status") return;
    // The status event does not always contain pi_id. Reload the authoritative
    // camera list immediately so source_id, state and snapshot metadata stay paired.
    refreshCameras().catch(() => undefined);
  });
  cameraPoll = setInterval(async () => {
    try {
      await refreshCameras();
    } catch {
      message.value = "鏡頭狀態更新失敗";
    }
  }, 10_000);
});
onUnmounted(() => {
  loadSequence++;
  snapshotSequence++;
  if (cameraPoll) clearInterval(cameraPoll);
  liveConnection?.disconnect();
  liveConnection = null;
  releaseImage();
});
</script>

<template>
  <div class="page">
    <aside><div class="aside-title"><h2>鏡頭 AOI</h2><span>{{ onlineCount }}/{{ cameras.length }} 在線</span></div>
      <p v-if="!cameras.length" class="no-cameras">等待樹莓派 MQTT 註冊…</p>
      <button v-for="c in sortedCameras" :key="c.source_id"
        :class="{ active: selected === c.source_id, online: c.state === 'online', offline: c.state !== 'online' }"
        @click="selected = c.source_id">
        <span class="camera-name"><i aria-hidden="true"></i><strong>{{ c.pi_id || "舊版" }} / {{ c.camera_id }}</strong>
          <b>{{ c.state === "online" ? "在線" : "離線" }}</b></span>
        <small>{{ lastSeenText(c) }} · {{ c.has_aoi ? "AOI 已設定" : "尚未設定" }}{{
          c.snapshot_url ? " · 有即時快照" : " · 無快照" }}</small>
      </button>
    </aside>
    <main>
      <header><div><div class="active-title"><h2>{{ active?.source_id || "請選擇鏡頭" }}</h2>
        <span v-if="active" :class="active.state === 'online' ? 'status-online' : 'status-offline'">
          {{ active.state === "online" ? "● 在線" : "○ 離線" }}
        </span></div><p>依序點四個角，拖曳圓點可調整。</p></div>
        <button @click="loadCamera">更新畫面</button></header>
      <div v-if="imageUrl" class="stage" @wheel="zoomImage">
        <div class="frame" :style="{ transform: `scale(${imageZoom})` }"><img :src="imageUrl" alt="鏡頭最新畫面" />
          <svg viewBox="0 0 1 1" preserveAspectRatio="none" @pointerdown="addPoint">
            <polygon v-if="points.length >= 3" :points="points.map(p => p.join(',')).join(' ')" />
            <circle v-for="(p,i) in points" :key="i" :cx="p[0]" :cy="p[1]" r=".008"
              @pointermove="($event.buttons & 1) && movePoint(i, $event)" @pointerdown.stop />
          </svg>
        </div>
      </div>
      <p v-else class="empty">{{ message || "目前沒有可用的即時快照" }}</p>
      <footer>
      <button @click="points = []">重畫</button>
      <button class="primary" :disabled="points.length !== 4" @click="save">儲存 AOI</button>
      <span>{{ message }}</span>
      </footer>
    </main>
  </div>
</template>

<style scoped>
.page {
  display:grid;
  grid-template-columns:280px 1fr;
  gap:18px;
  height:100%;
}
aside,main {
  background:#fff;
  border:1px solid #dfe8e5;
  border-radius:14px;
  padding:16px;
}
aside {
  overflow:auto;
}
.aside-title,.active-title {
  display:flex;
  align-items:center;
  justify-content:space-between;
  gap:10px;
}
.aside-title>span {
  font-size:12px;
  color:#14705c;
  background:#e2f3ee;
  padding:4px 8px;
  border-radius:999px;
  white-space:nowrap;
}
.no-cameras {
  padding:18px 8px;
  text-align:center;
  border:1px dashed #b8c7c2;
  border-radius:9px;
}
aside button {
  display:flex;
  flex-direction:column;
  width:100%;
  text-align:left;
  margin:7px 0;
  padding:11px;
  border:1px solid transparent;
  border-radius:9px;
  background:#f1f6f4;
}
.camera-name {
  display:flex;
  align-items:center;
  width:100%;
  gap:7px;
}
.camera-name i {
  width:9px;
  height:9px;
  border-radius:50%;
  background:#9aa5a2;
  box-shadow:0 0 0 3px #e5e9e8;
}
.camera-name strong {
  flex:1;
}
.camera-name b {
  font-size:11px;
  font-weight:700;
  color:#7a8582;
}
.online .camera-name i {
  background:#16a36f;
  box-shadow:0 0 0 3px #d5f4e8;
}
.online .camera-name b,.status-online {
  color:#087a51;
}
.offline {
  opacity:.62;
}
.offline .camera-name b,.status-offline {
  color:#8a5555;
}
aside button.active {
  background:#dff2ec;
  color:#126b58;
  border-color:#78cbb4;
  opacity:1;
}
small,p {
  color:#74817d;
}
.active-title {
  justify-content:flex-start;
}
.active-title span {
  font-size:12px;
  font-weight:700;
}
main {
  display:flex;
  flex-direction:column;
  min-width:0;
}
header,footer {
  display:flex;
  align-items:center;
  justify-content:space-between;
  gap:12px;
}
h2,p {
  margin:0 0 6px;
}
.stage {
  position:relative;
  flex:1;
  min-height:0;
  background:#17201e;
  display:grid;
  place-items:center;
  overflow:auto;
  align-items:start;
  justify-items:center;
}
.frame {
  position:relative;
  display:grid;
  max-width:100%;
  max-height:100%;
  transform-origin:top center;
}
.frame img {
  grid-area:1/1;
  max-width:100%;
  max-height:100%;
  display:block;
}
.frame svg {
  grid-area:1/1;
  width:100%;
  height:100%;
  cursor:crosshair;
}
.stage polygon {
  fill:#18a57a44;
  stroke:#20d09b;
  stroke-width:.006;
}
.stage circle {
  fill:#fff;
  stroke:#e45151;
  stroke-width:.006;
  cursor:move;
}
button {
  cursor:pointer;
  padding:8px 12px;
}
.primary {
  background:#14705c;
  color:#fff;
  border:0;
  border-radius:7px;
}
.empty {
  display:grid;
  place-items:center;
  flex:1;
  text-align:center;
}
footer {
  justify-content:flex-start;
  padding-top:12px;
}
@media(max-width:800px) {
  .page {
    grid-template-columns:1fr;
    grid-template-rows:auto 1fr;
  }
}
</style>
