<script setup lang="ts">
import { RouterLink, RouterView } from "vue-router";
</script>

<template>
  <div class="shell">
    <header>
      <div class="brand"><span class="brand-mark">鮨</span><strong>盤況中心</strong></div>
      <nav aria-label="主要功能">
        <RouterLink to="/dashboard">即時監控</RouterLink>
        <RouterLink to="/tables">桌位瀏覽</RouterLink>
        <RouterLink to="/editor">地圖設定</RouterLink>
        <RouterLink to="/review">事件覆核</RouterLink>
        <RouterLink to="/camera-aoi">鏡頭 AOI</RouterLink>
      </nav>
    </header>
    <main><RouterView /></main>
  </div>
</template>

<style>
* { box-sizing: border-box; }
:root { color-scheme: light; font-family: Inter, system-ui, "Noto Sans TC", sans-serif; }
body { margin: 0; background: #f4f7f6; color: #24312e; }
button, input, select { font: inherit; }
.shell { display: flex; flex-direction: column; height: 100vh; }
header {
  height: 68px;
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 28px;
  background: #fff;
  border-bottom: 1px solid #dfe8e5;
}
.brand { display: flex; align-items: center; gap: 10px; font-size: 18px; color: #183c34; }
.brand-mark {
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  border-radius: 10px;
  background: #e2f3ee;
  color: #16745f;
}
nav { display: flex; gap: 6px; align-items: center; }
nav a { padding: 9px 14px; border-radius: 9px; color: #66736f; text-decoration: none; font-size: 14px; }
nav a:hover { background: #f1f6f4; color: #254d43; }
nav a.router-link-active { background: #e2f3ee; color: #126b58; font-weight: 700; }
main { flex: 1; min-height: 0; overflow: auto; padding: 18px 22px; }
@media (max-width: 700px) {
  header {
    padding: 0 14px;
  }
  .brand strong {
    display: none;
  }
  nav a {
    padding: 8px 9px;
  }
  main {
    padding: 14px;
  }
}
</style>
