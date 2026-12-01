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
    <p v-if="status" role="status">{{ status }}</p>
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
    <form v-if="editing" class="card editor" @submit.prevent="save">
      <h2>{{ selected === undefined ? "新增人員" : "編輯人員" }}</h2>
      <label>帳號<input v-model.trim="form.username" :disabled="selected !== undefined" required maxlength="64" /></label>
      <label>姓名<input v-model.trim="form.nickname" required maxlength="12" /></label>
      <label>角色<select v-model.number="form.permission"><option :value="0">查看者</option><option :value="1">管理員</option></select></label>
      <label>密碼<input v-model="form.password" type="password" autocomplete="new-password"
        :required="selected === undefined" maxlength="72" :placeholder="selected === undefined ? '至少 12 bytes' : '留空保留原密碼'" /></label>
      <label class="state"><input v-model="form.freeze" type="checkbox" /> 停用帳號</label>
      <div class="heading"><button type="button" :disabled="busy" @click="editing = false">取消</button><button :disabled="busy">儲存</button></div>
    </form>
  </section>
</template>

<style scoped>
.heading { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.card { background: white; border: 1px solid #dfe8e5; border-radius: 8px; overflow: auto; }
table { min-width: 500px; width: 100%; border-collapse: collapse; text-align: left; }
th, td { padding: 10px 14px; border-bottom: 1px solid #e4ebe8; }
th { background: #f2f7f5; }
button, input, select { padding: 6px 9px; border: 1px solid #cedbd7; border-radius: 6px; background: white; }
button { cursor: pointer; color: #126b58; }
.editor { margin-top: 16px; padding: 16px; max-width: 420px; display: grid; gap: 10px; }
h2 { margin: 0 0 4px; }
label { display: grid; gap: 4px; }
.state { display: block; }
</style>
