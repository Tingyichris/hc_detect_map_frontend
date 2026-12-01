<script setup lang="ts">
import { onMounted, ref } from "vue";
import { api, type Staff } from "@/api/rest";

const staff = ref<Staff[]>([]);
const selected = ref<number>();
const editing = ref(false);
const ready = ref(false);
const busy = ref(false);
const status = ref("");
const form = ref({ username: "", nickname: "", permission: 0, freeze: false, password: "" });

function open(user?: Staff) {
  selected.value = user?.id;
  form.value = { username: user?.username ?? "", nickname: user?.nickname ?? "",
    permission: user?.permission ?? 0, freeze: user?.freeze ?? false, password: "" };
  status.value = "";
  editing.value = true;
}

function message(error: unknown) {
  if (error instanceof Error) {
    const [code, ...body] = error.message.split(" ");
    if (code === "403") return "需要管理員權限";
    try {
      const { detail } = JSON.parse(body.join(" "));
      if (typeof detail === "string") return detail;
    } catch { /* Use the generic message for non-API failures. */ }
  }
  return "操作失敗，請重試";
}

async function load() {
  try {
    staff.value = await api.staff();
    ready.value = true;
  } catch (error) { status.value = message(error); }
}

async function save() {
  if (busy.value) return;
  busy.value = true;
  status.value = "";
  const { username, password, ...changes } = form.value;
  const data = { ...changes, ...(password ? { password } : {}) };
  try {
    if (selected.value === undefined) await api.addStaff({ ...data, username });
    else await api.updateStaff(selected.value, data);
    editing.value = false;
    form.value.password = "";
    status.value = "已儲存";
    await load();
  } catch (error) { status.value = message(error); }
  finally { busy.value = false; }
}

onMounted(load);
</script>

<template>
  <section class="page-frame staff">
    <header class="page-head">
      <div><h1>人員管理</h1><p>管理登入帳號與權限；停用的帳號無法登入。</p></div>
      <button v-if="ready" class="page-action" @click="open()">＋ 新增人員</button>
    </header>
    <p v-if="status && !editing" role="status">{{ status }}</p>
    <div v-if="ready" class="card">
      <table>
        <thead><tr><th>帳號</th><th>姓名</th><th>角色</th><th>狀態</th><th>操作</th></tr></thead>
        <tbody><tr v-for="user in staff" :key="user.id">
          <td>{{ user.username }}</td><td>{{ user.nickname }}</td>
          <td>{{ user.permission === 1 ? "管理員" : "查看者" }}</td>
          <td>{{ user.freeze ? "停用" : "啟用" }}</td>
          <td><button @click="open(user)">編輯</button></td>
        </tr></tbody>
      </table>
    </div>
    <div v-if="editing" class="backdrop" @click.self="busy || (editing = false)" @keydown.esc="editing = false">
    <form class="dialog" role="dialog" aria-modal="true" :aria-label="selected === undefined ? '新增人員' : '編輯人員'" @submit.prevent="save">
      <h2>{{ selected === undefined ? "新增人員" : "編輯人員" }}</h2>
      <p v-if="status && editing" class="error" role="alert">{{ status }}</p>
      <label>帳號<input v-model.trim="form.username" :disabled="selected !== undefined" required maxlength="64" /></label>
      <label>姓名<input v-model.trim="form.nickname" required maxlength="12" /></label>
      <label>角色<select v-model.number="form.permission"><option :value="0">查看者</option><option :value="1">管理員</option></select></label>
      <label>密碼<input v-model="form.password" type="password" autocomplete="new-password"
        :required="selected === undefined" maxlength="72" :placeholder="selected === undefined ? '至少 12 bytes' : '留空保留原密碼'" /></label>
      <label class="state"><input v-model="form.freeze" type="checkbox" /> 停用帳號</label>
      <div class="buttons"><button type="button" :disabled="busy" @click="editing = false">取消</button><button class="primary" :disabled="busy">{{ busy ? "儲存中…" : "儲存" }}</button></div>
    </form>
    </div>
  </section>
</template>

<style scoped>
.card { background: white; border: 1px solid #dfe8e5; border-radius: 8px; overflow: auto; }
table { min-width: 500px; width: 100%; border-collapse: collapse; text-align: left; }
th, td { padding: 10px 14px; border-bottom: 1px solid #e4ebe8; }
th { background: #f2f7f5; }
button, input, select { padding: 6px 9px; border: 1px solid #cedbd7; border-radius: 6px; background: white; }
button { cursor: pointer; color: #126b58; }
.backdrop { position: fixed; inset: 0; z-index: 50; display: grid; place-items: center; padding: 16px; background: rgba(20, 35, 31, .45); }
.dialog { width: min(420px, 100%); display: grid; gap: 12px; padding: 20px; background: #fff; border-radius: 12px; box-shadow: 0 12px 40px rgba(0, 0, 0, .2); }
h2 { margin: 0 0 4px; font-size: 18px; }
label { display: grid; gap: 4px; font-size: 14px; color: #39534c; }
.state { display: flex; align-items: center; gap: 6px; }
.dialog input:not([type=checkbox]), .dialog select { padding: 8px 10px; }
.buttons { display: flex; justify-content: flex-end; gap: 8px; margin-top: 4px; }
.primary { background: #146c59; border-color: #146c59; color: #fff; font-weight: 600; }
.error { margin: 0; padding: 8px 10px; background: #fff4f2; color: #8a2a1d; border-radius: 6px; }
</style>
