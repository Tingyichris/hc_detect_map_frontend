<script setup lang="ts">
import { useEditor } from "./useEditorContext";

const { state, edits, io } = useEditor();
const { closed, beltSpeedMmS } = state;
const { mapName, tracks, trackId, activeTrack } = io.library;
</script>

<template>
  <section class="me-section">
    <h2 class="me-section-title">基本資訊</h2>
    <div class="me-fields">
      <label class="me-field">
        <span>地圖名稱 <em>*</em></span>
        <input v-model.trim="mapName" maxlength="80" placeholder="例如：一樓迴轉台" />
        <small>輸入容易辨識的名稱，地圖列表會顯示這個名稱。</small>
      </label>
      <label class="me-field">
        <span>軌道類型 <em>*</em></span>
        <select :value="closed ? 'loop' : 'line'" @change="edits.setClosed(($event.target as HTMLSelectElement).value === 'loop')">
          <option value="loop">封閉環狀（迴轉台）</option>
          <option value="line">開放直線（有起點與終點）</option>
        </select>
        <small>迴轉壽司輸送帶通常是封閉環狀。</small>
      </label>
      <label class="me-field">
        <span>輸送帶速度</span>
        <div class="me-unit"><input v-model.number="beltSpeedMmS" type="number" min="0.001" step="1" placeholder="例如 80" /><b>mm/s</b></div>
        <small>用來估算盤子在鏡頭之間移動的時間；不確定可以留空。</small>
      </label>
      <div class="me-field">
        <span>軌道</span>
        <div class="me-inline">
          <select v-if="tracks.length > 1" :value="trackId" aria-label="目前編輯的軌道" @change="io.selectTrack(($event.target as HTMLSelectElement).value)">
            <option v-for="track in tracks" :key="track.id" :value="track.id">{{ track.name }}</option>
          </select>
          <input v-if="activeTrack" v-model.trim="activeTrack.name" maxlength="80" aria-label="軌道名稱" />
          <button type="button" @click="io.addTrack">＋ 新增軌道</button>
          <button v-if="tracks.length > 1" type="button" class="me-danger" @click="io.removeTrack">刪除軌道</button>
        </div>
        <small>一張地圖可以有多條軌道；即時追蹤目前只使用第一條（主軌道）。</small>
      </div>
    </div>
  </section>
</template>
