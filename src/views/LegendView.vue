<script setup lang="ts">
import { ref } from "vue";
import LegendSwatch from "@/components/legend/LegendSwatch.vue";
import { CAMERAS, LINES, PLATES, SITUATIONS, type SwatchKind } from "@/components/legend/legendContent";

type Entry = { key: string; title: string; tag?: string; swatch?: SwatchKind; text: string[]; causes?: string[]; next?: string };

// Every section is a list of titles; one entry is open at a time.
const groups: Array<{ title: string; entries: Entry[] }> = [
  { title: "盤子狀態", entries: PLATES.map((item) => ({
    key: `plate-${item.swatch}`, title: item.name, swatch: item.swatch, text: [item.meaning],
    next: item.next && `接下來：${item.next}` })) },
  { title: "盤子卡住、消失、重複", entries: SITUATIONS.map((item) => ({
    key: `situation-${item.title}`, title: item.title, swatch: item.swatch, text: [item.why],
    causes: item.causes, next: `之後會怎樣：${item.then}` })) },
  { title: "鏡頭", entries: CAMERAS.map((item) => ({
    key: `camera-${item.swatch}`, title: item.name, swatch: item.swatch, text: [item.meaning] })) },
  { title: "軌道與線條（含虛線）", entries: LINES.map((item) => ({
    key: `line-${item.swatch}`, title: item.name, tag: item.where, swatch: item.swatch, text: [item.meaning] })) },
];
const openKey = ref<string | null>(null);
const toggle = (key: string) => (openKey.value = openKey.value === key ? null : key);
</script>

<template>
  <section class="page-frame legend">
    <header class="page-head">
      <div>
        <h1>狀態說明</h1>
        <p>點標題展開說明，一次只會展開一項。被客人拿走或已移除的盤子不會顯示在地圖上。</p>
      </div>
    </header>

    <section v-for="group in groups" :key="group.title" class="card">
      <h2>{{ group.title }}</h2>
      <div v-for="entry in group.entries" :key="entry.key" class="entry" :class="{ open: openKey === entry.key }">
        <button type="button" class="title" :aria-expanded="openKey === entry.key" @click="toggle(entry.key)">
          <span>{{ entry.title }}<small v-if="entry.tag" class="tag">{{ entry.tag }}</small></span>
          <i aria-hidden="true">{{ openKey === entry.key ? "−" : "+" }}</i>
        </button>
        <div v-if="openKey === entry.key" class="body">
          <LegendSwatch v-if="entry.swatch" :kind="entry.swatch" />
          <div>
            <p v-for="line in entry.text" :key="line">{{ line }}</p>
            <ul v-if="entry.causes"><li v-for="cause in entry.causes" :key="cause">{{ cause }}</li></ul>
            <p v-if="entry.next" class="next">{{ entry.next }}</p>
          </div>
        </div>
      </div>
    </section>
  </section>
</template>

<style scoped>
.card { background: #fff; border: 1px solid #dfe8e5; border-radius: 10px; padding: 14px 18px 6px; }
h2 { margin: 0; padding-bottom: 8px; font-size: 16px; color: #39534c; }
.entry { border-top: 1px solid #eef2f1; }
.title { width: 100%; display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 11px 4px; border: 0; background: none; font: inherit; font-size: 15px; color: #24312e; text-align: left; cursor: pointer; }
.title:hover { color: #146c59; }
.title i { flex: none; width: 22px; height: 22px; display: grid; place-items: center; border-radius: 50%; background: #eef2f1; color: #4f5d59; font-style: normal; }
.open .title { color: #146c59; font-weight: 600; }
.open .title i { background: #146c59; color: #fff; }
.tag { margin-left: 8px; padding: 1px 8px; border-radius: 999px; background: #eef2f1; color: #66736f; font-size: 12px; font-weight: 400; }
.body { display: grid; grid-template-columns: 172px minmax(0, 1fr); gap: 16px; align-items: start; padding: 2px 4px 14px; }
.body > div:only-child { grid-column: 1 / -1; }
p { margin: 0 0 4px; color: #4f5d59; line-height: 1.6; font-size: 14px; }
ul { margin: 4px 0 6px; padding-left: 20px; color: #4f5d59; font-size: 14px; line-height: 1.6; }
.next { color: #146c59; }
@media (max-width: 640px) { .body { grid-template-columns: 1fr; } }
</style>
