<script setup lang="ts">
import type { MapSummary } from "@/api/rest";

// One row per map: the backend keeps a single record for each map.
defineProps<{ maps: MapSummary[] }>();
const emit = defineEmits<{ create: []; open: [number]; refresh: []; remove: [MapSummary]; activate: [MapSummary] }>();
</script>

<template>
  <section class="page-frame library">
    <header class="page-head">
      <div><h1>地圖管理</h1><p>選擇地圖後，再進入編輯器繪製軌道和設定鏡頭。</p></div>
      <button class="page-action" type="button" @click="emit('create')">＋ 新增地圖</button>
    </header>
    <div class="library-card">
      <div class="library-bar"><h2>地圖列表</h2><button type="button" @click="emit('refresh')">重新整理</button></div>
      <div class="library-table">
        <table>
          <thead><tr><th scope="col">地圖名稱</th><th scope="col">使用狀態</th><th scope="col">操作</th></tr></thead>
          <tbody>
            <tr v-for="map in maps" :key="map.map_id || 'legacy'">
              <th scope="row">{{ map.map_name || "既有地圖" }}</th>
              <td><span class="status" :class="{ active: map.active }">{{ map.active ? "使用中" : "未使用" }}</span></td>
              <td class="library-actions">
                <button type="button" @click="emit('open', map.version)">編輯</button>
                <button v-if="!map.active" type="button" @click="emit('activate', map)">設為使用中</button>
                <button type="button" :disabled="map.active" :title="map.active ? '使用中的地圖不能刪除，請先把其他地圖設為使用中' : ''"
                  @click="emit('remove', map)">刪除</button>
              </td>
            </tr>
            <tr v-if="!maps.length"><td colspan="3">目前沒有可載入的地圖。</td></tr>
          </tbody>
        </table>
      </div>
    </div>
  </section>
</template>

<style scoped>
.library-bar { display: flex; align-items: center; justify-content: space-between; gap: 16px; }
h2 { margin: 0; font-size: 17px; }
.library-card { border: 1px solid #dfe8e5; border-radius: 12px; background: #fff; overflow: hidden; }
.library-bar { padding: 16px 20px; }
.library-table { overflow-x: auto; }
table { width: 100%; min-width: 540px; border-collapse: collapse; text-align: left; }
th, td { padding: 13px 20px; border-top: 1px solid #e5ece9; }
thead { background: #f2f7f5; color: #52625d; }
button, select { padding: 7px 11px; border: 1px solid #cedbd7; border-radius: 7px; background: #fff; color: #20574b; }
button { cursor: pointer; }
button:hover { background: #edf7f4; }
button:disabled { opacity: .45; cursor: not-allowed; }
.status { border-radius: 20px; padding: 4px 9px; background: #edf0ef; font-size: 12px; }
.status.active { background: #ddf2e9; color: #176049; }
.library-actions { white-space: nowrap; }
.library-actions button { margin-right: 8px; }
</style>
