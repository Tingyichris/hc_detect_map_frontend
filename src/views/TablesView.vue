<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from "vue";
import { api, type TableSessionDetail } from "@/api/rest";
import { connectLiveFeed, type LiveConnection, type ServerMsg } from "@/api/ws";
import { dishLabel } from "@/lib/dish";

type PlateClass = { name: string; price: number; color: string };
type TableCard = Omit<TableSessionDetail, "id"> & { id: number | string };

const sessions = ref<TableCard[]>([]);
const classes = ref<PlateClass[]>([]);
const loading = ref(true);
const error = ref("");
let refreshTimer: ReturnType<typeof setInterval> | null = null;
let liveConnection: LiveConnection | null = null;
const LIVE_SINCE_KEY = "hcdmap_tables_live_since";
const liveSince = (() => {
  const saved = Number(sessionStorage.getItem(LIVE_SINCE_KEY));
  if (Number.isFinite(saved) && saved > 0) return saved;
  const now = Date.now() / 1000;
  sessionStorage.setItem(LIVE_SINCE_KEY, String(now));
  return now;
})();

const classMap = computed(() =>
  Object.fromEntries(classes.value.map((item) => [item.name, item])),
);

function counts(session: TableCard) {
  const result: Record<string, number> = {};
  for (const plate of session.pickups) result[plate.class] = (result[plate.class] ?? 0) + 1;
  return result;
}

function total(session: TableCard) {
  return session.pickups.reduce(
    (sum, plate) => sum + Number(classMap.value[plate.class]?.price ?? 0),
    0,
  );
}

function timeLabel(ts: number) {
  return new Date(ts * 1000).toLocaleTimeString("zh-TW", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

async function refresh() {
  try {
    const [open, plateClasses, map] = await Promise.all([
      api.sessions("open"),
      api.plateClasses(),
      api.currentMap(),
    ]);
    classes.value = plateClasses;
    const openSessions = (await Promise.all(
      open.map((session) => api.session(Number(session.id))),
    )).map((session) => ({
      ...session,
      pickups: session.pickups.filter((pickup) => pickup.ts >= liveSince),
    }));

    const byTable = new Map(openSessions.map((session) => [session.table_id, session]));
    const configuredTables = map.cameras
      .filter((camera) => camera.role === "table" && typeof camera.table_id === "string")
      .map((camera) => String(camera.table_id).trim())
      .filter(Boolean);
    const tableIds = [...new Set([...configuredTables, ...byTable.keys()])];

    sessions.value = tableIds.map((tableId) => byTable.get(tableId) ?? {
      id: `table-${tableId}`,
      table_id: tableId,
      status: "idle",
      opened_at: "",
      closed_at: null,
      bill: 0,
      integrity: "ok",
      pickups: [],
    });
    sessions.value.sort((a, b) => a.table_id.localeCompare(b.table_id, undefined, { numeric: true }));
    error.value = "";
  } catch (err) {
    error.value = err instanceof Error ? err.message : String(err);
  } finally {
    loading.value = false;
  }
}

onMounted(() => {
  refresh();
  liveConnection = connectLiveFeed((message: ServerMsg) => {
    if (message.type === "pickup") refresh();
  });
  refreshTimer = setInterval(refresh, 30000);
});
onUnmounted(() => {
  if (refreshTimer) clearInterval(refreshTimer);
  liveConnection?.disconnect();
});
</script>

<template>
  <div class="tables-page">
    <p v-if="error" class="error">讀取失敗：{{ error }}</p>
    <div v-else-if="loading && !sessions.length" class="empty">正在讀取桌位資料…</div>
    <div v-else-if="!sessions.length" class="empty">目前沒有開啟的桌次</div>

    <section v-else class="table-grid">
      <article v-for="session in sessions" :key="session.id" class="table-card">
        <div class="card-head">
          <div><small>桌號</small><h2>{{ session.table_id }}</h2></div>
          <div class="totals">
          <strong>{{ session.pickups.length }} 盤</strong>
          <span>NT$ {{ total(session).toLocaleString() }}</span>
          </div>
        </div>

        <div class="class-summary">
          <span v-for="(amount, name) in counts(session)" :key="name">
            <i :style="{ background: classMap[name]?.color ?? '#8892a6' }" />
            {{ name }} × {{ amount }}
          </span>
          <span v-if="!session.pickups.length" class="muted">尚未取盤</span>
        </div>

        <div class="plate-list">
          <div v-for="plate in [...session.pickups].reverse()" :key="plate.gid" class="plate-row">
            <i class="plate" :style="{ '--plate-color': classMap[plate.class]?.color ?? '#8892a6' }" />
            <div><strong>{{ plate.class }}<template v-if="dishLabel(plate)"> · {{ dishLabel(plate) }}</template></strong><small>{{ plate.gid }}</small></div>
            <span>NT$ {{ Number(classMap[plate.class]?.price ?? 0).toLocaleString() }}</span>
            <time>{{ timeLabel(plate.ts) }}</time>
          </div>
        </div>
      </article>
    </section>
  </div>
</template>

<style scoped>
.tables-page { max-width: 1500px; margin: 0 auto; }
.table-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(340px, 1fr)); gap: 16px; }
.table-card {
  min-height: 270px;
  display: flex;
  flex-direction: column;
  background: #fff;
  border: 1px solid #dfe8e5;
  border-radius: 14px;
  box-shadow: 0 5px 18px rgba(32,63,55,.045);
  overflow: hidden;
}
.card-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 17px 18px 13px;
  border-bottom: 1px solid #e7eeeb;
}
.card-head small {
  color: #85908d;
}
.card-head h2 {
  margin: 2px 0 0;
  color: #176653;
  font-size: 25px;
}
.totals {
  display: flex;
  flex-direction: column;
  align-items: end;
  gap: 3px;
}
.totals strong {
  font-size: 18px;
}
.totals span {
  color: #66736f;
  font-size: 13px;
}
.class-summary {
  min-height: 44px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 13px;
  padding: 10px 18px;
  background: #f8faf9;
  font-size: 12px;
}
.class-summary span {
  display: flex;
  align-items: center;
  gap: 5px;
}
.class-summary i {
  width: 10px;
  height: 10px;
  border-radius: 50%;
}
.plate-list {
  max-height: 280px;
  overflow-y: auto;
  padding: 4px 18px 10px;
  scrollbar-width: thin;
  scrollbar-color: #8db5aa #edf3f1;
}
.plate-row {
  display: grid;
  grid-template-columns: 28px 1fr auto 62px;
  align-items: center;
  gap: 9px;
  min-height: 52px;
  border-bottom: 1px solid #edf1f0;
}
.plate-row:last-child {
  border-bottom: 0;
}
.plate-row div {
  display: flex;
  flex-direction: column;
}
.plate-row strong {
  font-size: 13px;
}
.plate-row small, time {
  color: #8a9692;
  font-size: 10px;
}
.plate-row > span {
  color: #405650;
  font-size: 12px;
}
.plate {
  width: 24px;
  height: 24px;
  border: 6px solid var(--plate-color);
  border-radius: 50%;
  background: white;
  box-shadow: 0 1px 3px #0002;
}
.empty, .error {
  padding: 45px;
  text-align: center;
  background: #fff;
  border: 1px solid #dfe8e5;
  border-radius: 14px;
  color: #7d8a86;
}
.error {
  color: #bd535d;
}
.muted {
  color: #98a29f;
}
@media (max-width: 650px) {
  .table-grid {
    grid-template-columns: 1fr;
  }
  .plate-row {
    grid-template-columns: 28px 1fr auto;
  }
  .plate-row time {
    display: none;
  }
}
</style>
