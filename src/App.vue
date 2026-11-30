<script setup lang="ts">
import { RouterLink, RouterView, useRoute, useRouter } from "vue-router";
import hcLogo from "./hc-logo.png";
import { api } from "./api/rest";
import { setSession } from "./api/session";

const route = useRoute();
const router = useRouter();
async function logout() {
  try { await api.logout(); } catch { /* Clear the local credential even if the server is unavailable. */ }
  setSession();
  await router.replace("/login");
}
</script>

<template>
  <div class="shell">
    <aside v-if="route.path !== '/login'" class="navigation">
      <div class="brand"><img class="brand-mark" :src="hcLogo" alt="HC" /><strong>盤況中心</strong></div>
      <nav aria-label="主要功能">
        <RouterLink to="/dashboard">總覽</RouterLink>
        <RouterLink to="/orders">訂單設定</RouterLink>
        <RouterLink to="/plates">盤子設定</RouterLink>
        <RouterLink to="/tables">桌位設定</RouterLink>
        <RouterLink to="/editor">地圖編輯</RouterLink>
        <RouterLink to="/camera-aoi">鏡頭編輯</RouterLink>
        <RouterLink class="secondary-link" to="/review">事件覆核</RouterLink>
      </nav>
      <button type="button" class="logout" @click="logout">登出</button>
    </aside>
    <main><RouterView /></main>
  </div>
</template>

<style>
* { box-sizing: border-box; }
:root { color-scheme: light; font-family: Inter, system-ui, "Noto Sans TC", sans-serif; }
body { margin: 0; background: #f4f7f6; color: #24312e; }
button, input, select { font: inherit; }
.shell { display: flex; height: 100vh; }
.navigation {
  width: 200px;
  flex: 0 0 200px;
  display: flex;
  flex-direction: column;
  gap: 24px;
  padding: 20px 12px;
  background: #202a29;
  border-right: 1px solid #34423f;
}
.brand { display: flex; align-items: center; gap: 10px; font-size: 18px; color: #fff; }
.brand-mark {
  display: block;
  width: 54px;
  height: 34px;
  object-fit: contain;
  background: #fff;
  border-radius: 5px;
}
nav { display: flex; gap: 5px; flex-direction: column; }
nav a { padding: 10px 14px; border-radius: 6px; color: #dce7e3; text-decoration: none; font-size: 14px; }
nav a:hover { background: #31423e; }
nav a.router-link-active { background: #d46a32; color: #151c1b; font-weight: 700; }
.secondary-link { margin-top: 14px; border-top: 1px solid #50605c; }
.logout { margin-top: auto; border: 1px solid #50605c; border-radius: 6px; padding: 7px; background: transparent; color: white; cursor: pointer; }
.shell > main { flex: 1; min-width: 0; min-height: 0; overflow: auto; padding: 18px 22px; }
@media (max-width: 700px) {
  .shell { flex-direction: column; }
  .navigation { width: auto; flex: none; gap: 8px; padding: 10px; }
  nav { flex-direction: row; overflow-x: auto; }
  nav a { padding: 7px 9px; white-space: nowrap; }
  .secondary-link { margin-top: 0; border-top: 0; }
  .shell > main { padding: 12px; }
}
</style>
