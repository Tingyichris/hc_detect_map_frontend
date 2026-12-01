<script setup lang="ts">
import type { SeatStatus } from "@/api/tables";
import { dateTime, money, orderNo } from "@/lib/format";

defineProps<{ seats: SeatStatus[]; busy: boolean }>();
const emit = defineEmits<{ change: [SeatStatus] }>();
</script>

<template>
  <div class="table-cards">
    <article v-for="seat in seats" :key="seat.id" class="table-card" :class="{ open: seat.order }">
      <div class="card-heading">
        <strong>{{ seat.name || seat.code }}</strong>
        <span class="state">{{ seat.order ? "營業中" : "空桌" }}</span>
      </div>
      <small>
        桌號 {{ seat.code }} ·
        <template v-if="seat.cameras.length">鏡頭 {{ seat.cameras.join("、") }}</template>
        <span v-else class="warn">尚未綁定鏡頭</span>
      </small>
      <small>{{ seat.order ? `${orderNo(seat.order.id)} · ${dateTime(seat.order.opened_at)} 開桌` : "　" }}</small>
      <div class="metrics">
        <span>{{ seat.order?.total_plates ?? 0 }} 盤</span>
        <strong>NT$ {{ money.format(seat.order?.bill ?? 0) }}</strong>
      </div>
      <button :disabled="busy" @click="emit('change', seat)">{{ seat.order ? "關桌" : "開桌" }}</button>
    </article>
    <p v-if="!seats.length">尚無桌位，請先到「桌位資料」新增。</p>
  </div>
</template>

<style scoped>
.table-cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr)); gap: 12px; }
.table-card { border: 1px solid #dfe8e5; border-radius: 8px; background: #fff; padding: 14px; display: grid; gap: 8px; }
.table-card.open { border-color: #9ccdbf; box-shadow: inset 3px 0 0 #146c59; }
.card-heading, .metrics { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.state, .table-card small { color: #66736f; }
.open .state { color: #146c59; font-weight: 600; }
.warn { color: #a5622a; }
.metrics strong { color: #146c59; }
button { padding: 6px 10px; border: 1px solid #cbd9d4; border-radius: 6px; background: #fff; cursor: pointer; }
</style>
