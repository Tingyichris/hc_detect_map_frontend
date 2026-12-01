<script setup lang="ts">
import { defineAsyncComponent, nextTick, onMounted, onUnmounted, ref } from "vue";
import MapLibraryPanel from "./MapLibraryPanel.vue";
import { api } from "@/api/rest";
import EditorActionBar from "@/components/editor/EditorActionBar.vue";
import EditorBasicInfo from "@/components/editor/EditorBasicInfo.vue";
import EditorSidePanel from "@/components/editor/EditorSidePanel.vue";
import EditorStatusBar from "@/components/editor/EditorStatusBar.vue";
import EditorToolRail from "@/components/editor/EditorToolRail.vue";
import { provideEditor } from "@/components/editor/useEditorContext";
import "@/components/editor/mapEditor.css";

// Map editor page: the map list, or the editor for one map. The editor's state and behaviour
// live in components/editor/* (shared through provideEditor); this page lays out the panels and
// wires the canvas to the pointer handlers.
const MapCanvas = defineAsyncComponent(() => import("@/components/MapCanvas.vue"));
const { state, ops, pointer, edits, io, loadReferenceData } = provideEditor();
const {
  imageUrl, maps, selectedVersion, loadedVersion, path, tool, canvasPath, closed, floorplanWidth,
  floorplanHeight, beltSpeedMmS, pointScale, cameras, hideIds, showDirection, showSegmentLengths,
  showTableIds, imageOpacity, coverageOn, mapRef, classColors, selVertex, selCam, hoverVertex,
  hoverCam, hoverSeg, snapClose, view, panHeld,
} = state;
const { mapName, tracks, trackId } = io.library;
const editing = ref(false);

async function removeMap(map: { map_id?: string; map_name?: string; active: boolean }) {
  if (map.active || !confirm(`刪除「${map.map_name || "既有地圖"}」？`)) return;
  try {
    await api.deleteMap(map.map_id || "legacy");
    await io.refreshMaps();
  } catch (error) {
    alert(error instanceof Error ? error.message : "刪除失敗");
  }
}
async function activateMap(map: { version: number; map_name?: string }) {
  const name = map.map_name || "既有地圖";
  if (!confirm(`把「${name}」設為使用中？即時追蹤會改用這張地圖，伺服器會重新載入，盤子會重新開始追蹤。`)) return;
  try {
    await api.activateMap(map.version);
    await io.refreshMaps();
  } catch (error) {
    alert(error instanceof Error ? error.message : "設為使用中失敗");
  }
}
async function showEditor() {
  editing.value = true;
  await nextTick();
  ops.resetView();
  loadReferenceData();
}
async function openVersion(version: number) {
  selectedVersion.value = version;
  await io.loadSelectedMap();
  if (loadedVersion.value === version) await showEditor();
}
async function startMap() {
  const previousId = io.library.mapId.value;
  io.newMap();
  if (io.library.mapId.value !== previousId) await showEditor();
}
function onEditorKey(event: KeyboardEvent) {
  if (editing.value) edits.onKey(event);
}

onMounted(() => {
  window.addEventListener("keydown", onEditorKey);
  window.addEventListener("keyup", edits.onKeyUp);
  window.addEventListener("resize", ops.resetView);
  void io.refreshMaps();
});
onUnmounted(() => {
  window.removeEventListener("keydown", onEditorKey);
  window.removeEventListener("keyup", edits.onKeyUp);
  window.removeEventListener("resize", ops.resetView);
});
</script>

<template>
  <MapLibraryPanel v-if="!editing" :maps="maps" @create="startMap" @open="openVersion" @refresh="io.refreshMaps" @remove="removeMap" @activate="activateMap" />
  <section v-else class="page-frame map-editor">
    <header class="page-head">
      <div>
        <button type="button" class="me-back" @click="editing = false">← 地圖列表</button>
        <h1>地圖編輯：{{ mapName || "未命名地圖" }}</h1>
        <p>先描繪輸送帶軌道，再放置鏡頭並綁定桌號；右側「設定檢查」會列出還沒完成的項目。</p>
      </div>
      <div class="page-actions"><button type="button" class="page-action" @click="io.save">儲存地圖</button></div>
    </header>

    <EditorBasicInfo />

    <section class="me-section">
      <h2 class="me-section-title">軌道地圖</h2>
      <EditorActionBar />
      <div class="me-workspace">
        <EditorToolRail />
        <div class="me-canvas">
          <div
            class="me-stage"
            :class="{ pan: panHeld || tool === 'pan' || tool === 'floorplan', draw: tool === 'draw' }"
            @mousedown="pointer.onDown" @mousemove="pointer.onMove" @mouseup="pointer.onUp"
            @mouseleave="pointer.onLeave" @dblclick="pointer.onDblClick"
            @contextmenu.prevent @wheel.prevent="ops.onWheel">
            <MapCanvas
              ref="mapRef"
              :image-url="imageUrl" :image-opacity="imageOpacity"
              :path="canvasPath" :control-path="path" :closed="closed"
              :other-tracks="tracks.filter(track => track.id !== trackId).map(track => track.track)"
              :cameras="cameras" :plates="[]" :class-colors="classColors"
              show-vertices :hide-ids="hideIds" :show-table-ids="showTableIds"
              :show-direction="showDirection" :show-segment-lengths="showSegmentLengths"
              :drawing="tool === 'draw'" :snap-close="snapClose"
              :selected-vertex="selVertex" :selected-camera-id="selCam"
              :hover-vertex="hoverVertex" :hover-camera-id="hoverCam" :hover-seg="hoverSeg"
              :canvas-width="floorplanWidth" :canvas-height="floorplanHeight"
              :max-render-pixels="2000000" :point-scale="pointScale"
              :speed-mm-per-second="beltSpeedMmS" :coverage="coverageOn" :view="view"
            />
          </div>
          <EditorStatusBar />
        </div>
        <EditorSidePanel />
      </div>
    </section>
  </section>
</template>
