<script setup lang="ts">
import { RouterLink, RouterView, useRoute, useRouter } from "vue-router";
import { ref, watch } from "vue";
import hcLogo from "./hc-logo.png";
import { api, type Staff } from "./api/rest";
import { setSession } from "./api/session";
import DashboardTopbar from "./components/DashboardTopbar.vue";
import ErrorNotice from "./components/ErrorNotice.vue";
import SidebarIcon from "./components/SidebarIcon.vue";

const route = useRoute();
const router = useRouter();
const collapsed = ref(localStorage.getItem("hcdmap-sidebar") === "collapsed");
const user = ref<Staff | null>(null);
const links = [
  ["/dashboard", "總覽", "dashboard"], ["/orders", "訂單設定", "orders"], ["/plates", "盤子設定", "plates"],
  ["/tables", "桌位設定", "tables"], ["/editor", "地圖編輯", "map"],
  ["/camera-aoi", "鏡頭編輯", "camera"], ["/review", "事件覆核", "review"], ["/staff", "人員管理", "staff"],
  ["/logs", "系統紀錄", "logs"], ["/legend", "狀態說明", "help"],
] as const;
const MANAGER_ONLY: readonly string[] = ["/staff", "/logs"];
watch(collapsed, value => localStorage.setItem("hcdmap-sidebar", value ? "collapsed" : "expanded"));
watch(() => route.path === "/login", async (login, _, onCleanup) => {
  let current = true;
  onCleanup(() => { current = false; });
  user.value = null;
  if (!login) {
    try {
      const account = await api.me();
      if (current) user.value = account;
    } catch { /* Session expiry is handled by the API client. */ }
  }
}, { immediate: true });
async function logout() {
  try { await api.logout(); } catch { /* Clear the local credential even if the server is unavailable. */ }
  setSession();
  await router.replace("/login");
}
</script>

<template>
  <div class="shell">
    <aside v-if="route.path !== '/login'" class="navigation" :class="{ collapsed }">
      <div class="brand"><img class="brand-mark" :src="hcLogo" alt="HC" /><strong v-if="!collapsed">盤況中心</strong></div>
      <button class="collapse" type="button" :aria-expanded="!collapsed" aria-controls="main-nav"
        :aria-label="collapsed ? '展開選單' : '收合選單'" @click="collapsed = !collapsed">
        {{ collapsed ? "»" : "« 收合選單" }}
      </button>
      <nav id="main-nav" aria-label="主要功能">
        <template v-for="[path, label, icon] in links" :key="path">
          <details v-if="path === '/tables' && !collapsed" :open="route.path.startsWith('/tables')">
            <summary><SidebarIcon :name="icon" />{{ label }}</summary>
            <RouterLink to="/tables">桌位資料</RouterLink>
            <RouterLink to="/tables/status">桌位狀況</RouterLink>
          </details>
          <RouterLink v-else-if="!MANAGER_ONLY.includes(path) || user?.permission === 1"
            :to="path === '/tables' ? '/tables/status' : path" :title="label" :aria-label="label">
            <SidebarIcon :name="icon" />
            <span v-if="!collapsed">{{ label }}</span>
          </RouterLink>
        </template>
      </nav>
    </aside>
    <div class="workspace">
      <DashboardTopbar :user="user" :login-page="route.path === '/login'" @logout="logout" />
      <main><RouterView /></main>
      <ErrorNotice />
    </div>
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
nav a { display: flex; align-items: center; gap: 10px; padding: 10px 14px; border-radius: 6px; color: #dce7e3; text-decoration: none; font-size: 14px; }
nav a svg { flex: none; }
nav summary { display: flex; gap: 10px; align-items: center; padding: 10px 14px; color: #dce7e3; cursor: pointer; }
nav summary::after { content: "▾"; margin-left: auto; }
nav details a { padding-left: 42px; }
nav a:hover { background: #31423e; }
nav a.router-link-active { background: #d46a32; color: #151c1b; font-weight: 700; }
.navigation.collapsed { width: 68px; flex-basis: 68px; }
.collapsed .brand-mark { width: 40px; }
.collapsed nav a { padding-inline: 0; justify-content: center; }
.collapse { border: 1px solid #50605c; border-radius: 6px; padding: 5px; background: transparent; color: white; cursor: pointer; }
.workspace { display: flex; flex: 1; min-width: 0; min-height: 0; flex-direction: column; }
.workspace > main { flex: 1; min-width: 0; min-height: 0; overflow: auto; padding: 18px 22px; }
@media (max-width: 700px) {
  .shell { flex-direction: column; }
  .navigation { width: auto; flex: none; gap: 8px; padding: 10px; }
  nav { flex-direction: row; overflow-x: auto; }
  nav a { padding: 7px 9px; white-space: nowrap; }
  .navigation.collapsed { width: auto; flex-basis: auto; }
  .collapsed nav a { padding-inline: 9px; }
  .workspace > main { padding: 12px; }
}
</style>
