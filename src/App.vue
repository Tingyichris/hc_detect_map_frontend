<script setup lang="ts">
import { RouterLink, RouterView } from "vue-router";
</script>

<template>
  <div class="shell">
    <nav>
      <strong>hc_detext_map</strong>
      <RouterLink to="/dashboard">儀表板</RouterLink>
      <RouterLink to="/editor">地圖編輯器</RouterLink>
      <RouterLink to="/review">覆核佇列</RouterLink>
    </nav>
    <main><RouterView /></main>
  </div>
</template>

<style>
* { box-sizing: border-box; }
body { margin: 0; font-family: system-ui, "Noto Sans TC", sans-serif; background: #0f1115; color: #e7e9ee; }
.shell { display: flex; flex-direction: column; height: 100vh; }
nav { display: flex; gap: 16px; align-items: center; padding: 10px 16px; background: #171a21; border-bottom: 1px solid #262a34; }
nav a { color: #9aa4b2; text-decoration: none; }
nav a.router-link-active { color: #4fd1c5; }
main { flex: 1; overflow: auto; padding: 16px; }
</style>
