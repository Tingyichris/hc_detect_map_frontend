<script setup lang="ts">
import { computed, onMounted, onUnmounted } from "vue";
import MapCanvas from "@/components/MapCanvas.vue";
import { useSessionsStore } from "@/stores/sessions";
import { useTrackStore } from "@/stores/track";

const track = useTrackStore();
const sessions = useSessionsStore();

const classColors = computed<Record<string, string>>(() =>
  Object.fromEntries(sessions.classes.map((c) => [c.name, c.color])),
);
const cameras = computed(() =>
  (track.map?.cameras ?? []).map((c) => ({
    id: String(c.id),
    marker_px: (c.marker_px ?? c.counting_point_px) as [number, number] | undefined,
    role: String(c.role ?? "table"),
    state: track.cameraStates[String(c.id)]?.state ?? "offline",
  })),
);

onMounted(async () => {
  await Promise.all([track.loadMap(), sessions.refresh()]);
  track.start();
});
onUnmounted(() => track.stop());
</script>

<template>
  <div class="dash">
    <section class="canvas-wrap">
      <div class="strip">
        <span>軌道盤數 <strong>{{ track.countTotal }}</strong></span>
        <span v-for="(n, k) in track.countByClass" :key="k" :style="{ color: classColors[k] }">
          {{ k }}: {{ n }}
        </span>
        <span>繞圈估計 {{ track.loopSecondsEst }}s</span>
        <span :class="{ warn: track.integrity !== 'ok' }">完整性: {{ track.integrity }}</span>
      </div>
      <MapCanvas
        :image-url="null"
        :path="(track.map?.track.path_px as [number, number][]) ?? []"
        :closed="track.map?.track.closed ?? true"
        :cameras="cameras"
        :plates="track.plates"
        :class-colors="classColors"
      />
    </section>

    <aside>
      <h3>各桌</h3>
      <ul class="tables">
        <li v-for="s in sessions.open" :key="String(s.id)">
          <strong>{{ s.table_id }}</strong>
          <button @click="sessions.close(String(s.table_id))">清桌</button>
        </li>
      </ul>

      <h3>最近取盤</h3>
      <ul class="pickups">
        <li v-for="(p, i) in track.recentPickups" :key="i">
          {{ p.table_id }} · {{ p.class }} · {{ p.confidence.toFixed(2) }}
        </li>
      </ul>
    </aside>
  </div>
</template>

<style scoped>
.dash { display: grid; grid-template-columns: 1fr 280px; gap: 16px; }
.strip { display: flex; gap: 18px; flex-wrap: wrap; padding: 8px 0; font-size: 13px; }
.strip .warn { color: #f6c453; }
aside h3 { margin: 12px 0 6px; font-size: 13px; color: #9aa4b2; }
.tables li { display: flex; justify-content: space-between; padding: 6px 0; border-bottom: 1px solid #20242e; }
.pickups li { padding: 4px 0; font-size: 12px; color: #b8c0cf; }
button { background: #2b3040; color: #e7e9ee; border: 1px solid #3a4152; border-radius: 5px; padding: 2px 8px; cursor: pointer; }
</style>
