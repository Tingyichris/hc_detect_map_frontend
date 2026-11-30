<script setup lang="ts">
import { useRoute } from "vue-router";
import type { Staff } from "@/api/rest";

defineProps<{ user: Staff | null; loginPage: boolean }>();
const emit = defineEmits<{ logout: [] }>();
const route = useRoute();
</script>

<template>
  <header class="topbar">
    <strong>盤況中心</strong>
    <div class="account">
      <RouterLink v-if="loginPage" :to="{ path: '/login', query: route.query }" aria-current="page">登入</RouterLink>
      <template v-else>
        <div v-if="user" class="identity">
          <span>{{ user.nickname || user.username }}</span>
          <small>{{ user.permission === 1 ? "管理員" : "查看者" }}</small>
        </div>
        <button type="button" @click="emit('logout')">登出</button>
      </template>
    </div>
  </header>
</template>

<style scoped>
.topbar { display: flex; justify-content: space-between; align-items: center; min-height: 58px; padding: 8px 22px; background: white; border-bottom: 1px solid #dfe8e5; }
.topbar strong { font-size: 18px; color: #203b35; }
.account { display: flex; align-items: center; gap: 14px; }
.identity { display: grid; text-align: right; line-height: 1.25; }
.identity small { color: #66736f; }
.account :is(button, a) { padding: 6px 12px; border: 1px solid #cedbd7; border-radius: 6px; background: #fff; color: #20574b; text-decoration: none; cursor: pointer; }
.account :is(button, a):hover { background: #edf7f4; }
@media (max-width: 700px) { .topbar { padding-inline: 12px; } }
</style>
