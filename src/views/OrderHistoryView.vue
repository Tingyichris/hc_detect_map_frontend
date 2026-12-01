<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { api, type OrderSummary, type PlateSetting, type TableSessionDetail } from "@/api/rest";
import { seatLabel, seatStatus, type SeatStatus } from "@/api/tables";
import OrderDetail from "@/components/orders/OrderDetail.vue";
import { errorMessage } from "@/lib/apiError";
import { dateTime, minutesBetween, money, orderNo, parseServerTime } from "@/lib/format";

const PERIODS = [["today", "今天"], ["week", "近 7 天"], ["all", "全部"]] as const;
const orders = ref<OrderSummary[]>([]);
const seats = ref<SeatStatus[]>([]);
const classes = ref<PlateSetting[]>([]);
const detail = ref<TableSessionDetail>();
const period = ref<(typeof PERIODS)[number][0]>("today");
const table = ref("");
const search = ref("");
const busy = ref(false);
const message = ref("");

const seatName = (code: string) => {
  const seat = seats.value.find(row => row.code === code);
  return seat ? seatLabel(seat) : `${code} 號桌`;
};
const visible = computed(() => {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  if (period.value === "week") start.setDate(start.getDate() - 6);
  const keyword = search.value.replace(/^#?0*/, "");
  return orders.value.filter(order => {
    const closed = parseServerTime(order.closed_at);
    return (period.value === "all" || (closed !== null && closed >= start))
      && (!table.value || order.table_id === table.value)
      && (!keyword || String(order.id).includes(keyword));
  });
});
const totals = computed(() => ({
  plates: visible.value.reduce((sum, order) => sum + (order.total_plates ?? 0), 0),
  bill: visible.value.reduce((sum, order) => sum + (order.bill ?? 0), 0),
}));

async function run(task: () => Promise<void>, fallback?: string) {
  if (busy.value) return;
  busy.value = true;
  message.value = "";
  try { await task(); } catch (error) { message.value = errorMessage(error, fallback); } finally { busy.value = false; }
}
const refresh = () => run(async () => {
  [orders.value, seats.value, classes.value] = await Promise.all([
    api.orderSummaries("closed"), seatStatus(), api.plateClasses(),
  ]);
}, "無法載入訂單，請稍後再試。");
const open = (order: OrderSummary) => run(async () => { detail.value = await api.session(order.id); });
const remove = (order: OrderSummary) => run(async () => {
  if (!confirm(`刪除歷史訂單 ${orderNo(order.id)}（${seatName(order.table_id)}）？刪除後無法復原。`)) return;
  await api.deleteOrder(order.id);
  if (detail.value?.id === order.id) detail.value = undefined;
  orders.value = orders.value.filter(row => row.id !== order.id);
}, "刪除失敗，請重新整理後再試。");
onMounted(refresh);
</script>

<template>
  <section class="history">
    <header class="page-head">
      <div><h1>訂單設定</h1><p>已關桌的訂單；點選一筆查看盤色明細。</p></div>
      <button type="button" :disabled="busy" @click="refresh">重新整理</button>
    </header>
    <div class="summary">
      <div><span>訂單</span><strong>{{ visible.length }}</strong></div>
      <div><span>盤數</span><strong>{{ totals.plates }}</strong></div>
      <div><span>金額</span><strong>NT$ {{ money.format(totals.bill) }}</strong></div>
    </div>
    <div class="filters">
      <div class="segmented" role="group" aria-label="期間">
        <button v-for="[key, label] in PERIODS" :key="key" type="button" :aria-pressed="period === key"
          @click="period = key">{{ label }}</button>
      </div>
      <select v-model="table" aria-label="桌位">
        <option value="">全部桌位</option>
        <option v-for="seat in seats" :key="seat.id" :value="seat.code">{{ seatLabel(seat) }}</option>
      </select>
      <input v-model.trim="search" type="search" placeholder="搜尋訂單編號" aria-label="搜尋訂單編號" />
    </div>
    <p v-if="message" class="message" role="status">{{ message }}</p>
    <div class="body" :class="{ split: detail }">
      <div class="list">
        <table>
          <thead><tr><th>訂單</th><th>桌位</th><th>時段</th><th class="num">盤數</th><th class="num">金額</th><th /></tr></thead>
          <tbody>
            <tr v-for="order in visible" :key="order.id" :class="{ selected: detail?.id === order.id }" @click="open(order)">
              <td class="mono">{{ orderNo(order.id) }}</td>
              <td>{{ seatName(order.table_id) }}</td>
              <td><div>{{ dateTime(order.opened_at) }}</div>
                <small>用餐 {{ minutesBetween(order.opened_at, order.closed_at) ?? "—" }} 分鐘</small></td>
              <td class="num">{{ order.total_plates ?? 0 }}</td>
              <td class="num strong">NT$ {{ money.format(order.bill ?? 0) }}</td>
              <td class="actions"><button type="button" class="danger" :disabled="busy" @click.stop="remove(order)">刪除</button></td>
            </tr>
            <tr v-if="!visible.length"><td colspan="6" class="empty">{{ busy ? "載入中…" : "這段期間沒有訂單。" }}</td></tr>
          </tbody>
        </table>
      </div>
      <OrderDetail v-if="detail" :order="detail" :seat-name="seatName(detail.table_id)" :classes="classes"
        @close="detail = undefined" />
    </div>
  </section>
</template>

<style scoped src="./OrderHistoryView.css"></style>
