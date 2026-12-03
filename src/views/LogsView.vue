<script setup lang="ts">
import { ref } from "vue";
import { fetchLogs, type LogEntry } from "@/api/logs";
import LogDetail from "@/components/logs/LogDetail.vue";
import { CATEGORY_LABELS, LEVEL_LABELS, RANGES, rangeStart } from "@/components/logs/logLabels";
import { errorMessage } from "@/lib/apiError";
import { clock } from "@/lib/format";

const PAGE_SIZE = 100;
const category = ref("");
const level = ref("");
const range = ref<string>("3600");
const keyword = ref("");
const entries = ref<LogEntry[]>([]);
const nextBeforeId = ref<number | null>(null);
const expanded = ref<number | null>(null);
const searched = ref(false);
const busy = ref(false);
const message = ref("");

async function load(more = false) {
  if (busy.value) return;
  busy.value = true;
  message.value = "";
  try {
    const page = await fetchLogs({
      category: category.value, level: level.value, q: keyword.value,
      since: rangeStart(range.value), limit: PAGE_SIZE,
      before_id: more ? nextBeforeId.value ?? undefined : undefined,
    });
    entries.value = more ? [...entries.value, ...page.items] : page.items;
    nextBeforeId.value = page.next_before_id;
    searched.value = true;
  } catch (error) {
    message.value = errorMessage(error, "無法讀取紀錄，請稍後再試。");
  } finally {
    busy.value = false;
  }
}
const date = (ts: number) => new Date(ts * 1000).toLocaleDateString("zh-TW", { month: "2-digit", day: "2-digit" });
</script>

<template>
  <section class="page-frame logs">
    <header class="page-head">
      <div>
        <h1>系統紀錄</h1>
        <p>按「查詢」才會向伺服器讀取，畫面不會自動更新。包含盤子進出鏡頭、融合判斷（輸入 gid 可查整條路徑與記帳原因）、鏡頭上下線、樹莓派與伺服器的回報、操作紀錄與錯誤。</p>
      </div>
    </header>
    <form class="filters" @submit.prevent="load()">
      <select v-model="category" aria-label="類別">
        <option value="">全部類別</option>
        <option v-for="(label, key) in CATEGORY_LABELS" :key="key" :value="key">{{ label }}</option>
      </select>
      <select v-model="level" aria-label="等級">
        <option value="">全部等級</option>
        <option v-for="(label, key) in LEVEL_LABELS" :key="key" :value="key">{{ label }}</option>
      </select>
      <select v-model="range" aria-label="時間範圍">
        <option v-for="[key, label] in RANGES" :key="key" :value="key">{{ label }}</option>
      </select>
      <input v-model.trim="keyword" type="search" placeholder="關鍵字：鏡頭、盤子編號、路徑、錯誤編號" aria-label="關鍵字" />
      <button class="primary" :disabled="busy">{{ busy ? "讀取中…" : "查詢" }}</button>
    </form>
    <p v-if="message" class="message" role="status">{{ message }}</p>
    <div v-if="searched" class="list">
      <table>
        <thead><tr><th>時間</th><th>類別</th><th>來源</th><th>內容</th></tr></thead>
        <tbody>
          <template v-for="entry in entries" :key="entry.id">
            <tr :class="['row', entry.level]" @click="expanded = expanded === entry.id ? null : entry.id">
              <td class="time">{{ date(entry.ts) }} {{ clock(entry.ts, true) }}</td>
              <td><span class="badge" :class="entry.category">{{ CATEGORY_LABELS[entry.category] ?? entry.category }}</span></td>
              <td class="source">{{ entry.source }}</td>
              <td><span v-if="entry.level !== 'info'" class="level">{{ LEVEL_LABELS[entry.level] }}</span>{{ entry.message }}</td>
            </tr>
            <tr v-if="expanded === entry.id" class="expanded"><td colspan="4"><LogDetail :entry="entry" /></td></tr>
          </template>
          <tr v-if="!entries.length"><td colspan="4" class="empty">這個條件下沒有紀錄。</td></tr>
        </tbody>
      </table>
      <button v-if="nextBeforeId" type="button" class="more" :disabled="busy" @click="load(true)">載入更早的紀錄</button>
    </div>
  </section>
</template>

<style scoped src="./LogsView.css"></style>
