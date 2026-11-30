<script setup lang="ts">
import { computed } from "vue";

type Version = { version: number; active: boolean; map_id?: string; map_name?: string };
const props = defineProps<{ maps: Version[] }>();
const emit = defineEmits<{ create: []; open: [number]; refresh: [] }>();
const groups = computed(() => {
  const grouped = new Map<string, Version[]>();
  for (const version of [...props.maps].sort((a, b) => b.version - a.version)) {
    const id = version.map_id || "legacy";
    const versions = grouped.get(id) || [];
    versions.push(version);
    grouped.set(id, versions);
  }
  return [...grouped.entries()];
});
</script>

<template>
  <section class="library">
    <div class="library-title">
      <div><h1>地圖管理</h1><p>選擇地圖後，再進入編輯器繪製軌道和設定鏡頭。</p></div>
      <button class="create" type="button" @click="emit('create')">＋ 新增地圖</button>
    </div>
    <div class="library-card">
      <div class="library-bar"><h2>地圖列表</h2><button type="button" @click="emit('refresh')">重新整理</button></div>
      <div class="library-table">
        <table>
          <thead><tr><th scope="col">地圖名稱</th><th scope="col">最新版本</th><th scope="col">使用狀態</th><th scope="col">操作</th></tr></thead>
          <tbody>
            <tr v-for="[id, versions] in groups" :key="id">
              <th scope="row">{{ versions[0].map_name || "既有地圖" }}</th>
              <td>v{{ versions[0].version }}</td>
              <td><span class="status" :class="{ active: versions.some(v => v.active) }">
                {{ versions.some(v => v.active) ? "已啟用" : "未啟用" }}
              </span></td>
              <td class="library-actions">
                <button type="button" @click="emit('open', versions[0].version)">編輯</button>
                <select v-if="versions.length > 1" aria-label="載入歷史版本" value=""
                  @change="emit('open', Number(($event.target as HTMLSelectElement).value)); ($event.target as HTMLSelectElement).value = ''">
                  <option disabled value="">歷史版本</option>
                  <option v-for="version in versions" :key="version.version" :value="version.version">
                    v{{ version.version }}{{ version.active ? "（啟用中）" : "" }}
                  </option>
                </select>
              </td>
            </tr>
            <tr v-if="!groups.length"><td colspan="4">目前沒有可載入的地圖。</td></tr>
          </tbody>
        </table>
      </div>
    </div>
  </section>
</template>

<style scoped>
.library { max-width: 1100px; margin: 12px auto; color: #24312e; }
.library-title, .library-bar { display: flex; align-items: center; justify-content: space-between; gap: 16px; }
.library-title { margin-bottom: 22px; }
h1, h2, p { margin: 0; }
h1 { font-size: 26px; }
h2 { font-size: 17px; }
p { margin-top: 5px; color: #62706c; }
.library-card { border: 1px solid #dfe8e5; border-radius: 12px; background: #fff; overflow: hidden; }
.library-bar { padding: 16px 20px; }
.library-table { overflow-x: auto; }
table { width: 100%; min-width: 540px; border-collapse: collapse; text-align: left; }
th, td { padding: 13px 20px; border-top: 1px solid #e5ece9; }
thead { background: #f2f7f5; color: #52625d; }
button, select { padding: 7px 11px; border: 1px solid #cedbd7; border-radius: 7px; background: #fff; color: #20574b; }
button { cursor: pointer; }
button:hover { background: #edf7f4; }
.create { background: #146c59; color: white; border-color: #146c59; white-space: nowrap; }
.create:hover { background: #105747; }
.status { border-radius: 20px; padding: 4px 9px; background: #edf0ef; font-size: 12px; }
.status.active { background: #ddf2e9; color: #176049; }
.library-actions { white-space: nowrap; }
.library-actions button { margin-right: 8px; }
</style>
