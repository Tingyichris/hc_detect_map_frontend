<script setup lang="ts">
import { useEditor } from "./useEditorContext";

const { state, history, files, io } = useEditor();
const { undoStack, redoStack, showSegmentLengths, showDirection, hideIds, showTableIds, coverageOn } = state;
</script>

<template>
  <div class="me-actions">
    <label class="me-button">更換底圖<input type="file" accept="image/*" hidden @change="io.onFile" /></label>
    <label class="me-button">讀取地圖<input type="file" accept=".json,application/json" hidden @change="files.importMap" /></label>
    <button type="button" class="me-button" @click="files.exportMap">匯出地圖</button>
    <span class="me-divider" />
    <button type="button" class="me-button" :disabled="!undoStack.length" title="Ctrl+Z" @click="history.undo">↶ 復原</button>
    <button type="button" class="me-button" :disabled="!redoStack.length" title="Ctrl+Y" @click="history.redo">↷ 重做</button>
    <span class="me-divider" />
    <button type="button" class="me-button me-danger" @click="files.resetMap">重置地圖</button>
  </div>
  <div class="me-toggles">
    <label><input v-model="showSegmentLengths" type="checkbox" /> 顯示路徑長度</label>
    <label><input v-model="showDirection" type="checkbox" /> 顯示方向</label>
    <label><input :checked="!hideIds" type="checkbox" @change="hideIds = !($event.target as HTMLInputElement).checked" /> 顯示鏡頭編號</label>
    <label><input v-model="showTableIds" type="checkbox" /> 顯示桌號</label>
    <label><input v-model="coverageOn" type="checkbox" /> 顯示鏡頭覆蓋率</label>
  </div>
</template>
