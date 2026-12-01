<script setup lang="ts">
import { computed } from "vue";
import { TOOLS } from "./editorTypes";
import { useEditor } from "./useEditorContext";

const { state, notice } = useEditor();
const { tool, view, path, cameras, trackMiss, selCamObj } = state;
const hint = computed(() => {
  if (trackMiss.value) return "請點在軌道線上。";
  if ((tool.value === "zone" || tool.value === "turn") && !selCamObj.value) return "請先點選一台鏡頭。";
  return TOOLS.find((item) => item.id === tool.value)?.hint ?? "";
});
const label = computed(() => TOOLS.find((item) => item.id === tool.value)?.label ?? "");
</script>

<template>
  <div class="me-status" role="status">
    <b>{{ label }}</b>
    <span class="me-status-text" :class="{ notice: notice || trackMiss }">{{ notice || hint }}</span>
    <span class="me-status-meta">{{ path.length }} 個轉角 · {{ cameras.length }} 台鏡頭 · {{ Math.round(view.scale * 100) }}%</span>
  </div>
</template>
