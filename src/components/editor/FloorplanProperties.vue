<script setup lang="ts">
import { useEditor } from "./useEditorContext";

const { state, io } = useEditor();
const { imageUrl, floorplanWidth, floorplanHeight, imageOpacity } = state;
</script>

<template>
  <div class="me-props">
    <header><h4>底圖</h4></header>
    <label class="me-button me-block">{{ imageUrl ? "更換平面圖" : "選擇店內平面圖" }}
      <input type="file" accept="image/*" hidden @change="io.onFile" />
    </label>
    <div class="me-pair">
      <label class="me-field"><span>寬度 px</span>
        <input v-model.number="floorplanWidth" type="number" min="1" step="1" @change="io.resizeFloorplan" />
      </label>
      <label class="me-field"><span>高度 px</span>
        <input v-model.number="floorplanHeight" type="number" min="1" step="1" @change="io.resizeFloorplan" />
      </label>
    </div>
    <label class="me-field"><span>透明度 {{ Math.round(imageOpacity * 100) }}%</span>
      <input v-model.number="imageOpacity" type="range" min="0.1" max="1" step="0.05" />
      <small>底圖調淡一點，軌道和鏡頭會比較清楚。</small>
    </label>
    <p class="me-note">改變尺寸時，已畫的軌道和鏡頭會等比例縮放。</p>
  </div>
</template>
