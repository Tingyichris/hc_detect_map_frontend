<script setup lang="ts">
import { ref } from "vue";
import LegendSwatch from "@/components/legend/LegendSwatch.vue";
import { CAMERAS, LINES, PLATES, SITUATIONS, type SwatchKind } from "@/components/legend/legendContent";

type Entry = { title: string; tag?: string; swatch?: SwatchKind; text: string; causes?: string[]; next?: string };

// Only the four section titles are shown; opening one closes the others.
const groups: Array<{ title: string; entries: Entry[] }> = [
  { title: "盤子狀態", entries: PLATES.map((item) => ({
    title: item.name, swatch: item.swatch, text: item.meaning, next: item.next && `接下來：${item.next}` })) },
  { title: "盤子卡住、消失、重複", entries: SITUATIONS.map((item) => ({
    title: item.title, swatch: item.swatch, text: item.why, causes: item.causes, next: `之後會怎樣：${item.then}` })) },
  { title: "鏡頭", entries: CAMERAS.map((item) => ({ title: item.name, swatch: item.swatch, text: item.meaning })) },
  { title: "軌道與線條（含虛線）", entries: LINES.map((item) => ({
    title: item.name, tag: item.where, swatch: item.swatch, text: item.meaning })) },
];
const openGroup = ref<string | null>(null);
const toggle = (title: string) => (openGroup.value = openGroup.value === title ? null : title);
</script>

<template>
  <section class="page-frame legend">
    <header class="page-head">
      <div>
        <h1>狀態說明</h1>
        <p>點分類展開說明，一次只會展開一個分類。被客人拿走或已移除的盤子不會顯示在地圖上。</p>
      </div>
    </header>

    <section v-for="group in groups" :key="group.title" class="card" :class="{ open: openGroup === group.title }">
      <button type="button" class="title" :aria-expanded="openGroup === group.title" @click="toggle(group.title)">
        <span>{{ group.title }}</span>
        <i aria-hidden="true">{{ openGroup === group.title ? "−" : "+" }}</i>
      </button>
      <div v-if="openGroup === group.title" class="body">
        <article v-for="entry in group.entries" :key="entry.title" class="entry">
          <LegendSwatch v-if="entry.swatch" :kind="entry.swatch" />
          <div v-else class="no-swatch" aria-hidden="true">?</div>
          <div>
            <h3>{{ entry.title }}<small v-if="entry.tag" class="tag">{{ entry.tag }}</small></h3>
            <p>{{ entry.text }}</p>
            <ul v-if="entry.causes"><li v-for="cause in entry.causes" :key="cause">{{ cause }}</li></ul>
            <p v-if="entry.next" class="next">{{ entry.next }}</p>
          </div>
        </article>
      </div>
    </section>
  </section>
</template>

<style scoped>
.card { background: #fff; border: 1px solid #dfe8e5; border-radius: 10px; }
.title { width: 100%; display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 14px 18px; border: 0; background: none; font: inherit; font-size: 16px; font-weight: 600; color: #24312e; text-align: left; cursor: pointer; }
.title:hover { color: #146c59; }
.title i { flex: none; width: 24px; height: 24px; display: grid; place-items: center; border-radius: 50%; background: #eef2f1; color: #4f5d59; font-style: normal; }
.open .title { color: #146c59; border-bottom: 1px solid #e4ebe8; }
.open .title i { background: #146c59; color: #fff; }
.body { padding: 0 18px 6px; }
.entry { display: grid; grid-template-columns: 172px minmax(0, 1fr); gap: 16px; align-items: start; padding: 14px 0; border-bottom: 1px solid #eef2f1; }
.entry:last-child { border-bottom: 0; }
h3 { margin: 0 0 4px; font-size: 15px; color: #24312e; }
.tag { margin-left: 8px; padding: 1px 8px; border-radius: 999px; background: #eef2f1; color: #66736f; font-size: 12px; font-weight: 400; }
p { margin: 0 0 4px; color: #4f5d59; line-height: 1.6; font-size: 14px; }
ul { margin: 4px 0 6px; padding-left: 20px; color: #4f5d59; font-size: 14px; line-height: 1.6; }
.next { color: #146c59; }
.no-swatch { width: 170px; height: 48px; display: grid; place-items: center; border: 1px dashed #cbd9d4; border-radius: 6px; color: #9aa6a2; font-size: 20px; }
@media (max-width: 640px) { .entry { grid-template-columns: 1fr; } }
</style>
