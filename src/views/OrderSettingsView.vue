<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { api, type OrderSummary, type TableSessionDetail } from "@/api/rest";

const open = ref<OrderSummary[]>([]);
const closed = ref<OrderSummary[]>([]);
const configured = ref<string[]>([]);
const detail = ref<TableSessionDetail>();
const props = defineProps<{ historyOnly: boolean }>();
const history = computed(() => props.historyOnly);
const busy = ref(false);
const message = ref("");
const ready = ref(false);
const money = new Intl.NumberFormat("zh-TW", { maximumFractionDigits: 2 });
const orderNo = (id: number) => `#${String(id).padStart(6, "0")}`;
const time = (value?: string | null) => value
  ? new Date(/[zZ]|[+-]\d\d:\d\d$/.test(value) ? value : `${value}Z`).toLocaleString("zh-TW")
  : "—";
const tables = computed(() => [...new Set([
  ...configured.value, ...open.value.map(row => row.table_id),
])].sort((a, b) => a.localeCompare(b, "zh-TW", { numeric: true }))
  .map(id => ({ id, order: open.value.find(row => row.table_id === id) })));

async function refresh() {
  if (history.value) {
    closed.value = await api.orderSummaries("closed");
    ready.value = true;
    return;
  }
  const [active, map] = await Promise.all([
    api.orderSummaries("open"),
    api.currentMap().catch(error => {
      if (error instanceof Error && error.message.startsWith("404 ")) return null;
      throw error;
    }),
  ]);
  open.value = active;
  configured.value = (map?.cameras ?? []).flatMap(camera =>
    typeof camera.table_id === "string" && camera.table_id ? [camera.table_id] : []);
  ready.value = true;
}

function remove(order: OrderSummary) {
  void run(async () => {
    if (!confirm(`刪除歷史訂單 ${orderNo(order.id)}？`)) return;
    await api.deleteOrder(order.id);
    if (detail.value?.id === order.id) detail.value = undefined;
    await refresh();
  });
}

async function run(task: () => Promise<void>) {
  if (busy.value) return;
  busy.value = true;
  message.value = "";
  try { await task(); }
  catch (error) {
    message.value = error instanceof Error && error.message.startsWith("403 ")
      ? "需要管理員權限" : "操作失敗，請重新整理後再試。";
  } finally { busy.value = false; }
}

function changeTable(id: string, order?: OrderSummary) {
  void run(async () => {
    if (order) {
      const current = (await api.orderSummaries("open")).find(row => row.table_id === id);
      if (!current || current.id !== order.id) { await refresh(); message.value = "訂單已變更"; return; }
      if (!confirm(`關閉 ${id} 桌 ${orderNo(current.id)}？目前 ${current.total_plates ?? 0} 盤、${money.format(current.bill ?? 0)} 元。`)) return;
      await api.closeSession(id, current.id);
    } else {
      await api.openSession(id);
    }
    await refresh();
  });
}
watch(history, () => { ready.value = false; detail.value = undefined; void run(refresh); }, { immediate: true });
</script>

<template>
  <section class="orders">
    <h1>{{ history ? "訂單設定" : "桌位狀況" }}</h1>
    <div class="toolbar">
      <button :disabled="busy" @click="run(refresh)">重新整理</button>
      <span role="status">{{ message }}</span>
    </div>
    <div v-if="ready" class="table-wrap">
      <table>
        <thead><tr><th>桌位</th><th>訂單</th><th>開桌時間</th><th>{{ history ? "關桌時間" : "狀態" }}</th><th>盤數</th><th>金額</th><th>操作</th></tr></thead>
        <tbody v-if="!history">
          <tr v-for="{id, order} in tables" :key="id">
            <th scope="row">{{ id }}</th><td>{{ order ? orderNo(order.id) : "—" }}</td>
            <td>{{ time(order?.opened_at) }}</td><td>{{ order ? "營業中" : "空桌" }}</td>
            <td>{{ order?.total_plates ?? "—" }}</td><td>{{ order ? money.format(order.bill ?? 0) : "—" }}</td>
            <td><button :disabled="busy" @click="changeTable(id, order)">{{ order ? "關桌" : "開桌" }}</button></td>
          </tr>
          <tr v-if="!tables.length"><td colspan="7">請先在啟用地圖設定桌位。</td></tr>
        </tbody>
        <tbody v-else>
          <tr v-for="order in closed" :key="order.id">
            <th scope="row">{{ order.table_id }}</th><td>{{ orderNo(order.id) }}</td>
            <td>{{ time(order.opened_at) }}</td><td>{{ time(order.closed_at) }}</td>
            <td>{{ order.total_plates ?? "—" }}</td><td>{{ money.format(order.bill ?? 0) }}</td>
            <td><button :disabled="busy" @click="run(async () => { detail = await api.session(order.id) })">查看盤項</button>
              <button :disabled="busy" @click="remove(order)">刪除</button></td>
          </tr>
          <tr v-if="!closed.length"><td colspan="7">尚無歷史訂單。</td></tr>
        </tbody>
      </table>
    </div>
    <section v-if="history && detail" class="detail">
      <h2>{{ orderNo(detail.id) }} 取盤紀錄</h2>
      <button @click="detail = undefined">收合</button>
      <ul><li v-for="(pickup, index) in detail.pickups" :key="index">
        {{ new Date(pickup.ts * 1000).toLocaleString("zh-TW") }} · {{ pickup.class }} · {{ pickup.camera_id }}
      </li></ul>
    </section>
  </section>
</template>

<style scoped>
.orders { max-width: 1100px; margin: 0 auto; }
.toolbar { display: flex; align-items: center; gap: 8px; margin-bottom: 14px; flex-wrap: wrap; }
.table-wrap, .detail { overflow: auto; background: #fff; border: 1px solid #dfe8e5; border-radius: 8px; }
table { min-width: 680px; width: 100%; border-collapse: collapse; text-align: left; }
th, td { padding: 10px; border-bottom: 1px solid #e4ebe8; }
thead { background: #f2f7f5; }
button { padding: 6px 10px; border: 1px solid #cbd9d4; border-radius: 6px; background: #fff; }
button[aria-pressed=true] { background: #e2f3ee; color: #126b58; }
.detail { margin-top: 12px; padding: 14px; }
</style>
