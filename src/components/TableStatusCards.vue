<script setup lang="ts">
import type { OrderSummary } from "@/api/rest";

defineProps<{
  tables: Array<{ id: string; order?: OrderSummary }>;
  names: Record<string, string>;
  busy: boolean;
  orderNo: (id: number) => string;
  time: (value?: string | null) => string;
}>();
const emit = defineEmits<{ change: [string, OrderSummary | undefined] }>();
const money = new Intl.NumberFormat("zh-TW", { maximumFractionDigits: 2 });
</script>

<template>
  <div class="table-cards">
    <article v-for="{id, order} in tables" :key="id" class="table-card">
      <div class="card-heading"><strong>{{ names[id] || id }}</strong><span>{{ order ? "營業中" : "空桌" }}</span></div>
      <small>{{ order ? orderNo(order.id) + " · " + time(order.opened_at) : id }}</small>
      <div class="metrics"><span>{{ order?.total_plates ?? 0 }} 盤</span><strong>NT$ {{ money.format(order?.bill ?? 0) }}</strong></div>
      <button :disabled="busy" @click="emit('change', id, order)">{{ order ? "關桌" : "開桌" }}</button>
    </article>
    <p v-if="!tables.length">請先新增桌位。</p>
  </div>
</template>

<style scoped>
.table-cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr)); gap: 12px; }
.table-card { border: 1px solid #dfe8e5; border-radius: 8px; background: #fff; padding: 14px; display: grid; gap: 10px; }
.card-heading, .metrics { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.card-heading span, .table-card small { color: #66736f; }
.metrics strong { color: #146c59; }
button { padding: 6px 10px; border: 1px solid #cbd9d4; border-radius: 6px; background: #fff; }
</style>
