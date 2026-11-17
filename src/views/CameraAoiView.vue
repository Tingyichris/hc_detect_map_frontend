<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { api, type CameraInfo } from "@/api/rest";

type Pt = [number, number];
const cameras = ref<CameraInfo[]>([]);
const selected = ref("");
const points = ref<Pt[]>([]);
const imageUrl = ref("");
const message = ref("");
const active = computed(() => cameras.value.find((c) => c.source_id === selected.value));

async function loadCamera() {
  if (!selected.value) return;
  message.value = "載入中…";
  if (imageUrl.value) URL.revokeObjectURL(imageUrl.value);
  const [image, aoi] = await Promise.all([
    api.cameraSnapshot(selected.value), api.cameraAoi(selected.value),
  ]);
  imageUrl.value = URL.createObjectURL(image);
  points.value = (aoi.points ?? []).map((p) => [p[0], p[1]] as Pt);
  message.value = "";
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
  message.value = "AOI 已儲存並同步給樹莓派";
}
watch(selected, () => loadCamera().catch((e) => (message.value = String(e))));
onMounted(async () => {
  cameras.value = await api.cameras();
  if (cameras.value.length) selected.value = cameras.value[0].source_id;
});
onUnmounted(() => { if (imageUrl.value) URL.revokeObjectURL(imageUrl.value); });
</script>

<template>
  <div class="page">
    <aside><h2>鏡頭 AOI</h2><button v-for="c in cameras" :key="c.source_id"
      :class="{ active: selected === c.source_id }" @click="selected = c.source_id">
      <strong>{{ c.pi_id || "舊版" }} / {{ c.camera_id }}</strong>
      <small>{{ c.state }} · {{ c.has_aoi ? "AOI 已設定" : "尚未設定" }}</small>
    </button></aside>
    <main>
      <header><div><h2>{{ active?.source_id || "請選擇鏡頭" }}</h2><p>依序點四個角，拖曳圓點可調整。</p></div>
        <button @click="loadCamera">更新畫面</button></header>
      <div v-if="imageUrl" class="stage">
        <div class="frame"><img :src="imageUrl" alt="鏡頭最新畫面" />
          <svg viewBox="0 0 1 1" preserveAspectRatio="none" @pointerdown="addPoint">
            <polygon v-if="points.length >= 3" :points="points.map(p => p.join(',')).join(' ')" />
            <circle v-for="(p,i) in points" :key="i" :cx="p[0]" :cy="p[1]" r=".014"
              @pointermove="($event.buttons & 1) && movePoint(i, $event)" @pointerdown.stop />
          </svg>
        </div>
      </div>
      <p v-else class="empty">目前沒有可用快照</p>
      <footer><button @click="points = []">重畫</button><button class="primary" :disabled="points.length !== 4" @click="save">儲存 AOI</button><span>{{ message }}</span></footer>
    </main>
  </div>
</template>

<style scoped>
.page{display:grid;grid-template-columns:260px 1fr;gap:18px;height:100%}aside,main{background:#fff;border:1px solid #dfe8e5;border-radius:14px;padding:16px}aside{overflow:auto}aside button{display:flex;flex-direction:column;width:100%;text-align:left;margin:7px 0;padding:10px;border:0;border-radius:8px;background:#f1f6f4}aside button.active{background:#dff2ec;color:#126b58}small,p{color:#74817d}main{display:flex;flex-direction:column;min-width:0}header,footer{display:flex;align-items:center;justify-content:space-between;gap:12px}h2,p{margin:0 0 6px}.stage{position:relative;flex:1;min-height:0;background:#17201e;display:grid;place-items:center;overflow:hidden}.frame{position:relative;display:grid;max-width:100%;max-height:100%}.frame img{grid-area:1/1;max-width:100%;max-height:100%;display:block}.frame svg{grid-area:1/1;width:100%;height:100%;cursor:crosshair}.stage polygon{fill:#18a57a44;stroke:#20d09b;stroke-width:.006}.stage circle{fill:#fff;stroke:#e45151;stroke-width:.006;cursor:move}button{cursor:pointer;padding:8px 12px}.primary{background:#14705c;color:#fff;border:0;border-radius:7px}.empty{display:grid;place-items:center;flex:1}footer{justify-content:flex-start;padding-top:12px}@media(max-width:800px){.page{grid-template-columns:1fr;grid-template-rows:auto 1fr}}
</style>
