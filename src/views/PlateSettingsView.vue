<script setup lang="ts">
import { onMounted, ref } from "vue";
import { api, type PlateSetting } from "@/api/rest";

const rows = ref<PlateSetting[]>([]);
const ready = ref(false);
const busy = ref(false);
const feedback = ref("");
onMounted(async () => {
  try {
    rows.value = await api.plateClasses();
    ready.value = true;
  } catch {
    feedback.value = "無法載入盤子設定";
  }
});

async function save() {
  const items = rows.value.map(row => ({ ...row, name: row.name.trim() }));
  if (!items.length || items.some(row => !row.name || !Number.isFinite(row.price) || row.price < 0) ||
      new Set(items.map(row => row.name.toLowerCase())).size !== items.length) {
    feedback.value = "請填寫不重複的辨識代碼與有效金額";
    return;
  }
  busy.value = true;
  try {
    await api.savePlateClasses(items);
    rows.value = items;
    feedback.value = "已儲存";
  } catch {
    feedback.value = "儲存失敗";
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <section class="settings">
    <h1>盤子設定</h1>
    <form @submit.prevent="save">
      <div class="actions">
        <button type="button" :disabled="!ready || busy"
          @click="rows.push({ name: '', label: '', price: 0, color: '#888888' })">新增盤色</button>
        <button type="submit" class="primary" :disabled="!ready || busy">儲存</button>
        <span role="status">{{ feedback }}</span>
      </div>
      <div class="scroll">
        <table>
          <thead><tr><th>辨識代碼</th><th>顯示名稱</th><th>金額</th><th>顏色</th></tr></thead>
          <tbody>
            <tr v-for="(row, index) in rows" :key="index">
              <td><input v-model="row.name" aria-label="辨識代碼" maxlength="32" required /></td>
              <td><input v-model="row.label" aria-label="顯示名稱" maxlength="64" /></td>
              <td><input v-model.number="row.price" aria-label="金額" type="number" min="0" step="0.01" required /></td>
              <td><input v-model="row.color" aria-label="顏色" type="color" /></td>
            </tr>
            <tr v-if="ready && !rows.length"><td colspan="4">目前尚未設定盤色。</td></tr>
          </tbody>
        </table>
      </div>
    </form>
  </section>
</template>

<style scoped>
.settings { max-width: 1050px; margin: 0 auto; }
h1 { margin: 0 0 16px; }
form { background: white; border: 1px solid #dfe8e5; border-radius: 10px; overflow: hidden; }
.actions { display: flex; align-items: center; gap: 10px; padding: 14px; }
.scroll { overflow-x: auto; }
table { min-width: 540px; width: 100%; border-collapse: collapse; text-align: left; }
th, td { padding: 10px 14px; border-top: 1px solid #dfe8e5; }
th { background: #f4f7f6; }
button, input { border: 1px solid #cddad6; border-radius: 5px; padding: 6px 8px; }
input { width: 100%; }
input[type=color] { width: 44px; padding: 2px; }
.primary { background: #146c59; color: white; }
</style>
