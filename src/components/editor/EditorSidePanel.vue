<script setup lang="ts">
import type { Tool } from "./editorTypes";
import CameraProperties from "./CameraProperties.vue";
import FloorplanProperties from "./FloorplanProperties.vue";
import PointProperties from "./PointProperties.vue";
import { useEditor } from "./useEditorContext";

const { state, io } = useEditor();
const { tool, path, cameras, selCam, selVertex, selCamObj, coverageOn, coverageStats, pct, dupIds } = state;
const CHECK_LABELS = ["底圖", "軌道", "放置鏡頭", "鏡頭設定"];
const CHECK_TOOLS: Tool[] = ["floorplan", "draw", "camera", "edit"];

function goToCheck(index: number) {
  tool.value = index === 1 && path.value.length >= 3 ? "edit" : CHECK_TOOLS[index];
  if (index === 3 && !selCam.value && cameras.value.length) selCam.value = cameras.value[0].id;
}
function selectCamera(id: string) {
  selCam.value = id;
  selVertex.value = null;
}
</script>

<template>
  <aside class="me-side">
    <CameraProperties v-if="selCamObj" />
    <PointProperties v-else-if="selVertex !== null" />
    <FloorplanProperties v-else-if="tool === 'floorplan'" />
    <p v-else class="me-empty">用「選取調整」點選地圖上的轉角或鏡頭，這裡會顯示它的設定。</p>

    <section class="me-check">
      <h4>設定檢查</h4>
      <button v-for="(step, index) in io.steps.value" :key="step.n" type="button" :class="{ done: step.done }" @click="goToCheck(index)">
        <i>{{ step.done ? "✓" : "!" }}</i>
        <span><b>{{ CHECK_LABELS[index] }}</b><small>{{ step.detail }}</small></span>
      </button>
    </section>

    <section v-if="coverageOn && coverageStats.total" class="me-check">
      <h4>鏡頭覆蓋率</h4>
      <p class="me-coverage">
        <span><i class="green" />兩台以上 {{ pct(coverageStats.green) }}%</span>
        <span><i class="yellow" />一台 {{ pct(coverageStats.yellow) }}%</span>
        <span><i class="red" />沒有 {{ pct(coverageStats.red) }}%</span>
      </p>
    </section>

    <section class="me-check">
      <h4>鏡頭（{{ cameras.length }}）</h4>
      <ul class="me-cameras">
        <li v-for="camera in cameras" :key="camera.id">
          <button type="button" :class="{ on: camera.id === selCam, dup: dupIds.has(camera.id) }" @click="selectCamera(camera.id)">
            <b>{{ camera.id }}</b>
            <small>{{ camera.role === "source" ? "出餐口" : camera.table_id ? `${camera.table_id} 號桌` : "未綁桌號" }}</small>
          </button>
        </li>
        <li v-if="!cameras.length" class="me-empty">還沒有鏡頭，用「放置鏡頭」在軌道上新增。</li>
      </ul>
    </section>
  </aside>
</template>
