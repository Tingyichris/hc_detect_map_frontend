<script setup lang="ts">
import LegendSwatch from "@/components/legend/LegendSwatch.vue";
import { CAMERAS, LINES, PLATES, SITUATIONS } from "@/components/legend/legendContent";
</script>

<template>
  <section class="page-frame legend">
    <header class="page-head">
      <div>
        <h1>狀態說明</h1>
        <p>總覽與地圖編輯上的盤子、鏡頭和線條代表什麼，以及盤子卡住、消失或重複時是什麼情況。</p>
      </div>
    </header>
    <nav class="toc" aria-label="本頁內容">
      <a href="#plates">盤子狀態</a><a href="#situations">卡住、消失、重複</a><a href="#cameras">鏡頭</a><a href="#lines">軌道與線條</a>
    </nav>

    <section id="plates" class="card">
      <h2>盤子狀態</h2>
      <div v-for="item in PLATES" :key="item.swatch" class="row">
        <LegendSwatch :kind="item.swatch" />
        <div><h3>{{ item.name }}</h3><p>{{ item.meaning }}</p><p v-if="item.next" class="next">接下來：{{ item.next }}</p></div>
      </div>
      <p class="note">被客人拿走或已移除的盤子不會顯示在地圖上。</p>
    </section>

    <section id="situations" class="card">
      <h2>盤子卡住、消失、重複</h2>
      <article v-for="item in SITUATIONS" :key="item.title" class="row">
        <LegendSwatch v-if="item.swatch" :kind="item.swatch" />
        <div v-else class="no-swatch" aria-hidden="true">?</div>
        <div>
          <h3>{{ item.title }}</h3>
          <p>{{ item.why }}</p>
          <ul v-if="item.causes"><li v-for="cause in item.causes" :key="cause">{{ cause }}</li></ul>
          <p class="next">之後會怎樣：{{ item.then }}</p>
        </div>
      </article>
    </section>

    <section id="cameras" class="card">
      <h2>鏡頭</h2>
      <div v-for="item in CAMERAS" :key="item.swatch" class="row">
        <LegendSwatch :kind="item.swatch" />
        <div><h3>{{ item.name }}</h3><p>{{ item.meaning }}</p></div>
      </div>
    </section>

    <section id="lines" class="card">
      <h2>軌道與線條（含虛線）</h2>
      <div v-for="item in LINES" :key="item.swatch" class="row">
        <LegendSwatch :kind="item.swatch" />
        <div><h3>{{ item.name }}<span class="where">{{ item.where }}</span></h3><p>{{ item.meaning }}</p></div>
      </div>
    </section>
  </section>
</template>

<style scoped>
.toc { display: flex; flex-wrap: wrap; gap: 8px; }
.toc a { padding: 4px 12px; border: 1px solid #dfe8e5; border-radius: 999px; background: #fff; color: #146c59; text-decoration: none; font-size: 14px; }
.toc a:hover { background: #e9f5f1; }
.card { background: #fff; border: 1px solid #dfe8e5; border-radius: 10px; padding: 16px 18px; scroll-margin-top: 12px; }
h2 { margin: 0 0 4px; padding-bottom: 10px; border-bottom: 1px solid #e4ebe8; font-size: 17px; }
.row { display: grid; grid-template-columns: 172px minmax(0, 1fr); gap: 16px; align-items: start; padding: 14px 0; border-bottom: 1px solid #eef2f1; }
.row:last-of-type { border-bottom: 0; }
h3 { margin: 0 0 4px; font-size: 15px; color: #24312e; }
p { margin: 0 0 4px; color: #4f5d59; line-height: 1.6; font-size: 14px; }
ul { margin: 4px 0 6px; padding-left: 20px; color: #4f5d59; font-size: 14px; line-height: 1.6; }
.next { color: #146c59; }
.note { margin-top: 8px; color: #7a8783; font-size: 13px; }
.where { margin-left: 8px; padding: 1px 8px; border-radius: 999px; background: #eef2f1; color: #66736f; font-size: 12px; font-weight: 400; }
.no-swatch { width: 170px; height: 48px; display: grid; place-items: center; border: 1px dashed #cbd9d4; border-radius: 6px; color: #9aa6a2; font-size: 20px; }
@media (max-width: 640px) { .row { grid-template-columns: 1fr; } }
</style>
