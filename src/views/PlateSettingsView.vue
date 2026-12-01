<script setup lang="ts">
import { onMounted, ref } from "vue";
import { api, type PlateSetting } from "@/api/rest";

const rows = ref<PlateSetting[]>([]);
const ready = ref(false);
const canEdit = ref(false);
const busy = ref(false);
const feedback = ref("");
onMounted(async () => {
  try {
    const [items, user] = await Promise.all([api.plateClasses(), api.me()]);
    rows.value = items;
    canEdit.value = user.permission === 1;
    ready.value = true;
  } catch {
    feedback.value = "無法載入盤子設定";
  }
});

function remove(index: number) {
  const name = rows.value[index]?.label || rows.value[index]?.name;
  if (name && !confirm(`移除「${name}」？按下儲存後才會生效。`)) return;
  rows.value.splice(index, 1);
  feedback.value = "尚未儲存";
}

async function save() {
  if (!ready.value || !canEdit.value || busy.value) return;
  const items = rows.value.map(row => ({ ...row, name: row.name.trim() }));
  if (items.some(row => !row.name || !Number.isFinite(row.price) || row.price < 0) ||
      new Set(items.map(row => row.name.toLowerCase())).size !== items.length) {
    feedback.value = "請填寫不重複的辨識代碼與有效金額";
    return;
  }
  busy.value = true;
  try {
    await api.savePlateClasses(items);
    rows.value = items;
    feedback.value = "已儲存";
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    const status = /^(\d{3}) /.exec(message)?.[1];
    feedback.value = status === "403" ? "需要管理員權限"
      : status === "422" ? "請檢查盤色欄位"
      : status ? `儲存失敗（HTTP ${status}）` : "無法連線，請稍後再試";
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <section class="page-frame settings">
    <header class="page-head">
      <div><h1>盤子設定</h1><p>每種盤色的辨識代碼、顯示名稱與單價，結帳金額依此計算。</p></div>
    </header>
    <form @submit.prevent="save">
      <div class="actions">
        <button type="button" :disabled="!ready || !canEdit || busy"
          @click="rows.push({ name: '', label: '', price: 0, color: '#888888' })">新增盤色</button>
        <button type="submit" class="primary" :disabled="!ready || !canEdit || busy">儲存</button>
        <span role="status">{{ feedback || (ready && !canEdit ? "查看者無法修改盤色" : "") }}</span>
      </div>
      <div class="scroll">
        <table>
          <thead><tr><th>辨識代碼</th><th>顯示名稱</th><th>金額</th><th>顏色</th><th v-if="canEdit">操作</th></tr></thead>
          <tbody>
            <tr v-for="(row, index) in rows" :key="index">
              <td><input v-model="row.name" :disabled="!canEdit || busy" aria-label="辨識代碼" maxlength="32" required /></td>
              <td><input v-model="row.label" :disabled="!canEdit || busy" aria-label="顯示名稱" maxlength="64" /></td>
              <td><input v-model.number="row.price" :disabled="!canEdit || busy" aria-label="金額" type="number" min="0" step="0.01" required /></td>
              <td><input v-model="row.color" :disabled="!canEdit || busy" aria-label="顏色" type="color" /></td>
              <td v-if="canEdit"><button type="button" class="remove" :disabled="busy" @click="remove(index)">刪除</button></td>
            </tr>
            <tr v-if="ready && !rows.length"><td :colspan="canEdit ? 5 : 4">目前尚未設定盤色。</td></tr>
          </tbody>
        </table>
      </div>
    </form>
  </section>
</template>

<style scoped>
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
.remove { color: #a53426; white-space: nowrap; }
</style>
