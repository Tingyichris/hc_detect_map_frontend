<script setup lang="ts">
import { onMounted, ref } from "vue";
import { api } from "@/api/rest";
import { seatStatus, type SeatStatus } from "@/api/tables";
import { errorMessage } from "@/lib/apiError";
import { orderNo } from "@/lib/format";

const rows = ref<SeatStatus[]>([]);
const code = ref("");
const name = ref("");
const message = ref("");
const busy = ref(false);
const canEdit = ref(false);

onMounted(async () => {
  try {
    const [items, user] = await Promise.all([seatStatus(), api.me()]);
    rows.value = items;
    canEdit.value = user.permission === 1;
  } catch (error) { message.value = errorMessage(error, "無法載入桌位資料"); }
});

async function create() {
  if (busy.value || !canEdit.value) return;
  busy.value = true;
  try {
    await api.createTableSeat({ code: code.value, name: name.value || code.value });
    rows.value = await seatStatus();
    code.value = name.value = "";
    message.value = "已新增桌位";
  } catch (error) {
    message.value = errorMessage(error, "新增失敗，請確認桌號");
  } finally { busy.value = false; }
}
</script>

<template>
  <section class="seats">
    <h1>桌位資料</h1>
    <form v-if="canEdit" @submit.prevent="create">
      <label>桌號 <input v-model.trim="code" maxlength="32" required /></label>
      <label>名稱 <input v-model.trim="name" maxlength="64" /></label>
      <button :disabled="busy">新增桌子</button>
    </form>
    <p v-if="message" role="status">{{ message }}</p>
    <table>
      <thead><tr><th>桌號</th><th>名稱</th><th>綁定鏡頭</th><th>目前狀態</th></tr></thead>
      <tbody>
        <tr v-for="seat in rows" :key="seat.id">
          <td>{{ seat.code }}</td><td>{{ seat.name }}</td>
          <td>{{ seat.cameras.join("、") || "尚未綁定" }}</td>
          <td :class="{ open: seat.order }">{{ seat.order ? `營業中 ${orderNo(seat.order.id)}` : "空桌" }}</td>
        </tr>
        <tr v-if="!rows.length"><td colspan="4">尚無桌位資料。</td></tr>
      </tbody>
    </table>
  </section>
</template>

<style scoped>
.seats { max-width: 960px; margin: auto; }
form { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; margin-bottom: 14px; }
input, button { padding: 6px 10px; border: 1px solid #cedbd7; border-radius: 6px; background: white; }
button { background: #146c59; color: white; cursor: pointer; }
table { width: 100%; border-collapse: collapse; text-align: left; background: white; }
th, td { padding: 10px 14px; border-bottom: 1px solid #e4ebe8; }
.open { color: #146c59; font-weight: 600; }
</style>
