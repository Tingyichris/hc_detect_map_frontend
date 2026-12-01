<script setup lang="ts">
import { onMounted, ref } from "vue";
import { api } from "@/api/rest";
import { seatLabel, seatStatus, type SeatStatus } from "@/api/tables";
import TableStatusCards from "@/components/TableStatusCards.vue";
import { errorMessage } from "@/lib/apiError";
import { money, orderNo } from "@/lib/format";

const seats = ref<SeatStatus[]>([]);
const ready = ref(false);
const busy = ref(false);
const message = ref("");

async function run(task: () => Promise<void>) {
  if (busy.value) return;
  busy.value = true;
  message.value = "";
  try { await task(); }
  catch (error) { message.value = errorMessage(error, "操作失敗，請重新整理後再試。"); }
  finally { busy.value = false; }
}

async function refresh() {
  seats.value = await seatStatus();
  ready.value = true;
}

function change(seat: SeatStatus) {
  void run(async () => {
    if (!seat.order) {
      await api.openSession(seat.code);
    } else {
      const current = (await seatStatus()).find(row => row.code === seat.code)?.order;
      if (!current || current.id !== seat.order.id) {
        await refresh();
        message.value = "訂單已變更，請確認後再操作。";
        return;
      }
      const summary = `${current.total_plates} 盤、NT$ ${money.format(current.bill)}`;
      if (!confirm(`關閉 ${seatLabel(seat)} ${orderNo(current.id)}？目前 ${summary}。`)) return;
      await api.closeSession(seat.code, current.id);
    }
    await refresh();
  });
}

onMounted(() => run(refresh));
</script>

<template>
  <section class="status">
    <header>
      <div>
        <h1>桌位狀況</h1>
        <p>桌位來自「桌位資料」；要新增桌子請先到桌位資料登記。</p>
      </div>
      <button :disabled="busy" @click="run(refresh)">重新整理</button>
    </header>
    <p v-if="message" class="message" role="status">{{ message }}</p>
    <TableStatusCards v-if="ready" :seats="seats" :busy="busy" @change="change" />
  </section>
</template>

<style scoped>
.status { max-width: 1100px; margin: 0 auto; }
header { display: flex; align-items: flex-end; justify-content: space-between; gap: 12px; margin-bottom: 14px; }
h1 { margin: 0 0 4px; }
header p { margin: 0; color: #66736f; }
button { padding: 6px 12px; border: 1px solid #cbd9d4; border-radius: 6px; background: #fff; cursor: pointer; }
.message { padding: 8px 12px; background: #fff4f2; color: #8a2a1d; border-radius: 6px; }
</style>
