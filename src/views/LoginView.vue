<script setup lang="ts">
import { ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import hcLogo from "../hc-logo.png";
import { api } from "../api/rest";
import { setSession } from "../api/session";

const route = useRoute();
const router = useRouter();
const username = ref("");
const password = ref("");
const busy = ref(false);
const message = ref("");

async function login() {
  busy.value = true;
  message.value = "";
  try {
    const { token } = await api.login(username.value, password.value);
    setSession(token);
    const target = typeof route.query.redirect === "string" ? route.query.redirect : "";
    const valid = target.startsWith("/") && !target.startsWith("//") && !target.includes("\\")
      && router.resolve(target).matched.length && router.resolve(target).path !== "/login";
    await router.replace(valid ? target : "/dashboard");
  } catch {
    message.value = "登入失敗，請確認帳號與密碼。";
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <div class="login-page">
    <form @submit.prevent="login">
      <img :src="hcLogo" alt="HC" />
      <h1>盤況中心</h1>
      <label>帳號<input v-model.trim="username" autocomplete="username" required maxlength="64" /></label>
      <label>密碼<input v-model="password" type="password" autocomplete="current-password" required maxlength="72" /></label>
      <button :disabled="busy">{{ busy ? "登入中…" : "登入" }}</button>
      <p v-if="message" role="alert">{{ message }}</p>
    </form>
  </div>
</template>

<style scoped>
.login-page { min-height: 100%; display: grid; place-items: center; padding: 24px 0; }
form { width: min(100%, 380px); padding: 28px; display: grid; gap: 16px; background: #fff; border: 1px solid #dfe8e5; border-radius: 12px; }
img { width: 86px; justify-self: center; }
h1 { margin: 0 0 4px; text-align: center; }
label { display: grid; gap: 5px; }
input, button { border: 1px solid #cedbd7; border-radius: 6px; padding: 9px; }
button { border-color: #146c59; background: #146c59; color: #fff; cursor: pointer; }
p { margin: 0; color: #a53426; }
</style>
