<script setup lang="ts">
import { computed, ref } from "vue";
import type { PlateSetting, TableSessionDetail } from "@/api/rest";
import { clock, dateTime, minutesBetween, money, orderNo } from "@/lib/format";
import { dishLabel } from "@/lib/dish";

const props = defineProps<{ order: TableSessionDetail; seatName: string; classes: PlateSetting[] }>();
defineEmits<{ close: [] }>();
const showTimeline = ref(false);

const lines = computed(() => {
  const byName = new Map(props.classes.map(item => [item.name, item]));
  const counts = new Map<string, number>();
  for (const pickup of props.order.pickups) counts.set(pickup.class, (counts.get(pickup.class) ?? 0) + 1);
  return [...counts].map(([name, count]) => {
    const setting = byName.get(name);
    const price = Number(setting?.price ?? 0);
    return { name, label: setting?.label || name, color: setting?.color ?? "#b8c4c0", count, price, subtotal: price * count };
  }).sort((a, b) => b.subtotal - a.subtotal);
});
const plates = computed(() => lines.value.reduce((sum, line) => sum + line.count, 0));
const total = computed(() => props.order.bill ?? lines.value.reduce((sum, line) => sum + line.subtotal, 0));
const minutes = computed(() => minutesBetween(props.order.opened_at, props.order.closed_at));
</script>

<template>
  <aside class="order-detail" aria-label="訂單明細">
    <header>
      <div>
        <strong>{{ orderNo(order.id) }}</strong>
        <span>{{ seatName }}</span>
      </div>
      <button type="button" aria-label="關閉明細" @click="$emit('close')">×</button>
    </header>
    <dl>
      <div><dt>開桌</dt><dd>{{ dateTime(order.opened_at) }}</dd></div>
      <div><dt>關桌</dt><dd>{{ dateTime(order.closed_at) }}</dd></div>
      <div><dt>用餐</dt><dd>{{ minutes === null ? "—" : `${minutes} 分鐘` }}</dd></div>
    </dl>
    <p v-if="order.integrity !== 'ok'" class="integrity">此訂單期間有鏡頭異常，盤數可能不完整。</p>
    <table>
      <thead><tr><th>盤色</th><th>數量</th><th>單價</th><th>小計</th></tr></thead>
      <tbody>
        <tr v-for="line in lines" :key="line.name">
          <td><i class="dot" :style="{ background: line.color }" />{{ line.label }}</td>
          <td>{{ line.count }}</td><td>{{ money.format(line.price) }}</td><td>{{ money.format(line.subtotal) }}</td>
        </tr>
        <tr v-if="!lines.length"><td colspan="4" class="empty">沒有取盤紀錄。</td></tr>
      </tbody>
      <tfoot><tr><th>合計</th><td>{{ plates }}</td><td /><td>NT$ {{ money.format(total) }}</td></tr></tfoot>
    </table>
    <button v-if="order.pickups.length" type="button" class="link" @click="showTimeline = !showTimeline">
      {{ showTimeline ? "收合取盤時間" : `查看取盤時間（${order.pickups.length}）` }}
    </button>
    <ol v-if="showTimeline" class="timeline">
      <li v-for="(pickup, index) in order.pickups" :key="index">
        <span>{{ clock(pickup.ts) }}</span>{{ lines.find(line => line.name === pickup.class)?.label ?? pickup.class }}
        <b v-if="dishLabel(pickup)">{{ dishLabel(pickup) }}</b>
        <small>{{ pickup.camera_id }}</small>
      </li>
    </ol>
  </aside>
</template>

<style scoped src="./OrderDetail.css"></style>
