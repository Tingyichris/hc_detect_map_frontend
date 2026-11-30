<script setup lang="ts">
import { defineAsyncComponent, nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import MapLibraryPanel from "./MapLibraryPanel.vue";
import { api, type TableSeat } from "@/api/rest";
import { createEditorState } from "@/components/editor/editorState";
import { ROLES } from "@/components/editor/editorTypes";
import { TRACK_HIT_PX } from "@/lib/validate";
import { useEditorEdits } from "@/components/editor/useEditorEdits";
import { useEditorHistory } from "@/components/editor/useEditorHistory";
import { useEditorPointer } from "@/components/editor/useEditorPointer";
import { useMapPersistence } from "@/components/editor/useMapPersistence";
import { useTrackOps } from "@/components/editor/useTrackOps";

// Editor. Three tools:
//   繪製軌道 – click to append a corner, drag a placed corner to move it, click the start
//             point (or double-click / Enter) to finish; Shift locks runs to 0/45/90°.
//   編輯軌道 – drag points to move, click a segment to insert, Delete removes.
//   鏡頭     – click to drop a camera (auto id cam-1, cam-2…), drag to move, edit id/role
//             in the side list.
// Wheel = zoom at cursor, Space-drag / middle-drag = pan, Ctrl+Z / Ctrl+Y = undo / redo.
// Save emits real view_span / counting_point / role / optional pickup_zone fields via mapDoc.ts.
// State and behaviour live in components/editor/*; this file only wires them to the template.
const state = createEditorState();
const history = useEditorHistory(state);
const ops = useTrackOps(state);
const pointer = useEditorPointer(state, ops, history);
const edits = useEditorEdits(state, ops, history, pointer.finishDraw);
const io = useMapPersistence(state, ops, history);
const { mapId, mapName, tracks, trackId, activeTrack } = io.library;
const editing = ref(false);

const {
  imageUrl, maps, selectedVersion, loadedVersion, path, tool, canvasPath, closed, floorplanWidth,
  floorplanHeight, beltSpeedMmS, pointScale, cameras, cameraSources, guideStep, hideIds, showDirection,
  coverageOn, mapRef, classColors, selVertex, selCam, hoverVertex, hoverCam, hoverSeg, snapClose,
  trackMiss, view, panHeld, undoStack, redoStack, dupIds, coverageStats, pct, selCamObj,
  zoneCount, pickMode,
} = state;
const { undo, redo } = history;
const { onWheel, resetView } = ops;
const { onDown, onMove, onUp, onLeave, onDblClick } = pointer;
const {
  setStart, reversePath, removeVertex, removeCamera, confirmSpan,
  clearZone, clearTurnPoint, renameCam, setRole, setTableId, toggleClosed, editVertexCoord, clearPath, clearCameras,
  onKey, onKeyUp,
} = edits;
const {
  onFile, resizeFloorplan, refreshMaps, loadSelectedMap, save, steps,
  guideSteps, currentStepReady, goGuideStep,
} = io;

const MapCanvas = defineAsyncComponent(() => import("@/components/MapCanvas.vue"));
let cameraSourcesLoaded = false;
const tableSeats = ref<TableSeat[]>([]);
const seatsUnavailable = ref(false);

function bindTable(event: Event) {
  const camera = selCamObj.value;
  if (!camera) return;
  const code = (event.target as HTMLSelectElement).value;
  setTableId(camera, code, tableSeats.value.find(seat => seat.code === code)?.id);
}

async function removeMap(map: { map_id?: string; map_name?: string; active: boolean }) {
  if (map.active || !confirm(`刪除「${map.map_name || "既有地圖"}」？`)) return;
  try {
    await api.deleteMap(map.map_id || "legacy");
    await refreshMaps();
  } catch (error) {
    alert(error instanceof Error ? error.message : "刪除失敗");
  }
}

async function showEditor() {
  editing.value = true;
  await nextTick();
  resetView();
  seatsUnavailable.value = false;
  tableSeats.value = [];
  api.tableSeats().then(rows => {
    tableSeats.value = rows;
    for (const camera of cameras.value) {
      if (camera.role !== "table" || camera.t_id !== undefined) continue;
      camera.t_id = rows.find(seat => seat.code === camera.table_id)?.id;
    }
  }).catch(() => { seatsUnavailable.value = true; });
  if (!cameraSourcesLoaded) {
    api.cameras().then((rows) => {
      cameraSources.value = rows;
      cameraSourcesLoaded = true;
    }).catch(() => undefined);
  }
}

async function openVersion(version: number) {
  selectedVersion.value = version;
  await loadSelectedMap();
  if (loadedVersion.value === version) await showEditor();
}

async function startMap() {
  const previousId = mapId.value;
  io.newMap();
  if (mapId.value !== previousId) await showEditor();
}

function onEditorKey(event: KeyboardEvent) {
  if (editing.value) onKey(event);
}

// ------------------------------------------------------------------ left rail layout
const leftScrollTop = ref(0);
const guideRef = ref<HTMLElement | null>(null);
const toolbarRef = ref<HTMLElement | null>(null);
const panelRef = ref<HTMLElement | null>(null);
const leftHeaderHeight = ref(268);
let leftRailObserver: ResizeObserver | null = null;

function measureLeftHeader() {
  leftHeaderHeight.value = (guideRef.value?.offsetHeight ?? 0) + (toolbarRef.value?.offsetHeight ?? 0) + 10;
}
function scrollLeftRail(ev: WheelEvent) {
  if (panelRef.value) panelRef.value.scrollTop += ev.deltaY;
}

onMounted(() => {
  window.addEventListener("keydown", onEditorKey);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("resize", resetView);
  void refreshMaps();
  leftRailObserver = new ResizeObserver(measureLeftHeader);
});
watch([guideRef, toolbarRef], ([guide, toolbar]) => {
  leftRailObserver?.disconnect();
  if (guide) leftRailObserver?.observe(guide);
  if (toolbar) leftRailObserver?.observe(toolbar);
  if (guide && toolbar) measureLeftHeader();
});
onUnmounted(() => {
  window.removeEventListener("keydown", onEditorKey);
  window.removeEventListener("keyup", onKeyUp);
  window.removeEventListener("resize", resetView);
  leftRailObserver?.disconnect();
});
</script>

<template>
  <MapLibraryPanel v-if="!editing" :maps="maps" @create="startMap" @open="openVersion" @refresh="refreshMaps" @remove="removeMap" />
  <div v-if="editing" class="editor-library-bar">
    <button type="button" @click="editing = false">← 地圖列表</button>
    <label>地圖名稱 <input v-model.trim="mapName" maxlength="80" /></label>
    <button type="button" class="save-map" @click="save">儲存</button>
  </div>
  <div v-if="editing" class="editor">
    <section
      ref="guideRef"
      class="guide"
      :style="{ transform: `translateY(-${leftScrollTop}px)` }"
      @wheel.prevent="scrollLeftRail">
      <div class="guide-head">
        <div><span>地圖設定精靈</span><strong>依照步驟完成設定</strong></div>
        <small>第 {{ guideStep }} 步，共 {{ guideSteps.length }} 步</small>
      </div>
      <select
        class="guide-select"
        :value="guideStep"
        @change="goGuideStep(Number(($event.target as HTMLSelectElement).value))">
        <option v-for="s in guideSteps" :key="s.n" :value="s.n" :disabled="s.disabled">
          {{ s.done ? "✓" : s.n }}　{{ s.label }}
        </option>
      </select>
      <ol class="guide-steps">
        <li v-for="s in guideSteps" :key="s.n">
          <button :class="{ active: guideStep === s.n, done: s.done }" :disabled="s.disabled" @click="goGuideStep(s.n)">
            <i>{{ s.done ? "✓" : s.n }}</i><span>{{ s.label }}</span>
          </button>
        </li>
      </ol>
    </section>

    <div
      ref="toolbarRef"
      class="toolbar"
      :style="{ transform: `translateY(-${leftScrollTop}px)` }"
      @wheel.prevent="scrollLeftRail">
      <template v-if="guideStep === 1">
        <label class="file-button">選擇店內平面圖<input type="file" accept="image/*" @change="onFile" /></label>
        <label class="floorplan-size">底圖寬度 <input
            v-model.number="floorplanWidth" type="number" min="1" step="1" @change="resizeFloorplan"
          /> px</label>
        <label class="floorplan-size">底圖高度 <input
            v-model.number="floorplanHeight" type="number" min="1" step="1" @change="resizeFloorplan"
          /> px</label>
        <label class="floorplan-size">輸送帶速度 <input
            v-model.number="beltSpeedMmS" type="number" min="0.001" step="1" placeholder="請輸入"
          /> mm/s</label>
        <span class="step-help">先放入平面圖，後續會在圖上描出輸送帶；沒有底圖也可以直接下一步。</span>
      </template>
      <template v-else-if="guideStep === 2">
        <div class="tools">
        <button :class="{ on: tool === 'draw' }" @click="tool = 'draw'">{{ path.length ? "繼續描繪" : "開始描繪" }}</button>
        <button v-if="tool === 'draw'" :disabled="path.length < (closed ? 3 : 2)" @click="pointer.finishDraw">完成描繪</button>
        <button v-else :class="{ on: tool === 'edit' }" @click="tool = 'edit'">調整軌道</button>
        </div>
        <span class="step-help">沿輸送帶依序點出轉角，點回起點即完成；按住 Shift 可畫水平／垂直線。</span>
      </template>
      <template v-else-if="guideStep === 3">
      <button class="primary" @click="tool = 'camera'">在地圖上放置鏡頭</button>
      <span class="step-help">沿輸送帶順序點選鏡頭所在位置。</span>
      </template>
      <template v-else-if="guideStep === 4"><span class="step-help">逐台填寫桌號；視野會自動連接到下一台鏡頭。</span></template>

      <div class="toolbar-end">
        <button v-if="guideStep > 1" @click="goGuideStep(guideStep - 1)">上一步</button>
        <button
          v-if="guideStep < guideSteps.length"
          class="primary"
          :disabled="!currentStepReady"
          @click="goGuideStep(guideStep + 1)">
        下一步</button>
        <span v-if="guideStep === 4 && !currentStepReady" class="step-help warn">
          {{ steps[3]?.detail }}
        </span>
        <details class="advanced"><summary>進階工具</summary><div class="advanced-menu">
          <label v-if="activeTrack">軌道名稱 <input v-model.trim="activeTrack.name" maxlength="80" /></label>
          <button type="button" :disabled="tracks.length < 2" @click="io.removeTrack">刪除軌道</button>
          <label><input type="checkbox" :checked="closed" @change="toggleClosed" /> 封閉環</label>
          <label><input v-model="showDirection" type="checkbox" /> 顯示方向</label>
          <label><input v-model="hideIds" type="checkbox" /> 隱藏編號</label>
          <label><input v-model="coverageOn" type="checkbox" /> 顯示覆蓋率</label>
          <button :disabled="!undoStack.length" @click="undo">復原</button>
          <button :disabled="!redoStack.length" @click="redo">重做</button>
          <button @click="resetView">符合視窗</button>
          <button v-if="guideStep === 2" @click="clearPath">清除軌道</button>
          <button v-if="guideStep >= 3" @click="clearCameras">清除鏡頭</button>
        </div></details>
      </div>
    </div>

    <div class="work">
      <div
        class="stage"
        :class="{ pan: panHeld, draw: tool === 'draw' }"
        @mousedown="onDown"
        @mousemove="onMove"
        @mouseup="onUp"
        @mouseleave="onLeave"
        @dblclick="onDblClick"
        @contextmenu.prevent
        @wheel.prevent="onWheel"
      >
        <MapCanvas
          ref="mapRef"
          :image-url="imageUrl"
          :path="canvasPath"
          :other-tracks="tracks.filter(track => track.id !== trackId).map(track => track.track)"
          :control-path="path"
          :closed="closed"
          :cameras="cameras"
          :plates="[]"
          :class-colors="classColors"
          show-vertices
          :hide-ids="hideIds"
          :show-direction="showDirection"
          :drawing="tool === 'draw'"
          :snap-close="snapClose"
          :selected-vertex="selVertex"
          :selected-camera-id="selCam"
          :hover-vertex="hoverVertex"
          :hover-camera-id="hoverCam"
          :hover-seg="hoverSeg"
          :canvas-width="floorplanWidth"
          :canvas-height="floorplanHeight"
          :max-render-pixels="2000000"
          :point-scale="pointScale"
          :speed-mm-per-second="beltSpeedMmS"
          :coverage="coverageOn"
          :view="view"
          show-segment-lengths
        />
      </div>

      <aside
        ref="panelRef"
        class="panel"
        :style="{ paddingTop: `${leftHeaderHeight}px` }"
        @scroll="leftScrollTop = ($event.target as HTMLElement).scrollTop">
        <div v-if="coverageOn && coverageStats.total" class="coverage-bar">
          <span><i class="sw green" /> ≥2 鏡頭 {{ pct(coverageStats.green) }}%</span>
          <span><i class="sw yellow" /> 1 鏡頭 {{ pct(coverageStats.yellow) }}%</span>
          <span><i class="sw red" /> 無 {{ pct(coverageStats.red) }}%</span>
          <span class="hint">依各鏡頭 view_span 弧段計算</span>
        </div>
        <template v-if="guideStep === 1">
          <h4>先準備一張平面圖</h4>
          <p class="hint">按上方「選擇店內平面圖」。如果暫時沒有，也可以按下一步，之後再補。</p>
        </template>

        <template v-else-if="guideStep === 3 || guideStep === 4">
          <h4>鏡頭 · 共 {{ cameras.length }}</h4>
          <p class="move-hint">按住右側地圖上的鏡頭圓點，即可拖曳移動。</p>
          <p class="hint">{{ guideStep === 3 ? "點地圖空白處新增鏡頭，再依軌道順序調整位置。" : "逐台選擇鏡頭並完成桌號與視野設定。" }}</p>
          <ul v-if="guideStep === 3" class="list">
            <li
              v-for="c in cameras"
              :key="c.id"
              :class="{ sel: c.id === selCam, dup: dupIds.has(c.id) }"
              @click="selCam = c.id"
            >
              <strong class="camera-name">{{ c.id }}</strong>
              <button class="x" @click.stop="removeCamera(c.id)">✕</button>
            </li>
            <li v-if="!cameras.length" class="empty">還沒有鏡頭</li>
          </ul>
          <div v-else class="property-fields">
            <label>選擇鏡頭
              <select v-model="selCam">
                <option :value="null" disabled>請選擇鏡頭</option>
                <option
                  v-for="c in cameras"
                  :key="c.id"
                  :value="c.id">
                {{ c.id }}{{ c.table_id ? ` · ${c.table_id}` : "" }}</option>
              </select>
            </label>
            <template v-if="selCamObj">
              <label>鏡頭編號<input class="cid" :value="selCamObj.id" @change="renameCam(selCamObj, $event)" /></label>
              <label>實體來源鏡頭
                <select v-model="selCamObj.source_id">
                  <option :value="undefined">尚未指定</option>
                  <optgroup
                    v-for="pi in [...new Set(cameraSources.map((source) => source.pi_id || '舊版'))]"
                    :key="pi"
                    :label="pi"
                  >
                    <option
                      v-for="source in cameraSources.filter((item) => (item.pi_id || '舊版') === pi)"
                      :key="source.source_id"
                      :value="source.source_id"
                    >{{ source.camera_id }} · {{ source.state === 'online' ? '在線' : '離線' }}</option>
                  </optgroup>
                </select>
              </label>
              <label>鏡頭用途
                <select :value="selCamObj.role" @change="setRole(selCamObj, $event)">
                  <option value="table">桌邊鏡頭</option>
                  <option value="source">出餐口鏡頭</option>
                </select>
              </label>
              <label v-if="selCamObj.role === 'table'">桌號
                <select :value="selCamObj.table_id ?? ''" @change="bindTable">
                  <option value="">選擇桌位</option>
                  <option v-if="selCamObj.table_id && !tableSeats.some(seat => seat.code === selCamObj?.table_id)"
                    :value="selCamObj.table_id">{{ selCamObj.table_id }}（既有桌號）</option>
                  <option v-for="seat in tableSeats" :key="seat.id" :value="seat.code">
                    {{ seat.code }}{{ seat.name === seat.code ? "" : " · " + seat.name }}
                  </option>
                </select>
              </label>
              <p v-if="selCamObj.role === 'table' && seatsUnavailable" class="warn">無法載入桌位，已保留既有設定。</p>
              <div class="turn-point-tools">
                <button :class="{ on: pickMode === 'turn' }" @click="pickMode = 'turn'">設定轉彎點</button>
                <button v-if="selCamObj.turn_point_px" @click="clearTurnPoint(selCamObj.id)">清除轉彎點</button>
              </div>
              <p v-if="pickMode === 'turn'" class="hint">請在這支鏡頭之後的軌道上點選轉彎點。</p>
            </template>
          </div>
          <p v-if="dupIds.size" class="warn">id 重複:{{ [...dupIds].join(", ") }}</p>

          <div v-if="guideStep === 4 && selCamObj" class="submode">
            <h5>{{ selCamObj.id }} · 軌道上的點</h5>
            <div class="tools">
              <button disabled :class="{ on: pickMode === 'span' }">
                相鄰鏡頭區段 · 自動
              </button>
              <button disabled :class="{ on: pickMode === 'count' }">
                鏡頭位置 · 自動
              </button>
              <button :class="{ on: pickMode === 'zone' }" @click="pickMode = 'zone'">
                取貨區 {{ zoneCount === 2 ? "✓" : "無" }}
              </button>
            </div>
            <p v-if="pickMode === 'span'" class="hint">
              此鏡頭到軌道方向的下一台鏡頭，會自動形成一個完整監控區段；移動鏡頭時同步更新。
            </p>
            <!-- WI-10 (D-7ii): operators ask why this must be marked at all. The answer comes
                 straight from mqtt-contract.md: the Pi reports pos_norm relative to its OWN
                 view (0=upstream edge, 1=downstream edge), so these two points are the only
                 thing that maps a detection onto the track. Do not claim auto-detection. -->
            <p v-else-if="pickMode === 'count'" class="hint">
              點軌道放<b>計數點</b>(限範圍內)。未放則預設用<b>上游端</b>(畫布虛線刻度)。
            </p>
            <p v-else class="hint">
              選填。點軌道放 2 點框出<b>取貨區</b> · 拖曳端點移動 · 不設則沿用整個視野範圍。
            </p>
            <!-- WI-12: unconfirmed auto span — say what it is and offer the one-click accept -->
            <p v-if="selCamObj.span_auto" class="warn">
              此範圍是<b>自動預設</b>的,還沒確認。相機實際看多遠只有裝機的人知道 —
              請拖曳兩端調整,或直接確認。
              <button class="inline" @click="confirmSpan(selCamObj.id)">確認這個範圍</button>
            </p>
            <p v-if="trackMiss" class="warn">請點在軌道線上(誤差 {{ TRACK_HIT_PX }}px 內)</p>
            <div class="row">
              <button v-if="zoneCount" @click="clearZone(selCamObj.id)">清除取貨區</button>
            </div>
          </div>
        </template>

        <template v-else-if="guideStep === 2">
          <h4>軌道點 · 共 {{ path.length }}<span v-if="!closed"> · 開放</span></h4>
          <p v-if="tool === 'draw'" class="hint">
            沿輸送帶行進方向依序點出<b>轉角</b>，點與點之間以直線連接；已放的點可直接拖曳調整。
            <br />點回<b>起點</b>、雙擊或按 Enter 完成。按住 <b>Shift</b> 鎖定水平／垂直／45°。
            <br />右鍵拖曳移動地圖 · 滾輪縮放 · 選取點後按 Delete 刪除。
          </p>
          <p v-else class="hint">
            拖曳點移動（按住 Shift 保持水平／垂直）· 點線段中間插入新點 · 拖曳線段整段平移
            <br />右鍵拖曳地圖 · 滾輪縮放 · Delete 刪除選取點
          </p>
          <ol class="list">
            <li
              v-for="(p, i) in path"
              :key="i"
              :class="{ sel: i === selVertex }"
              @click="((selVertex = i), (tool = tool === 'draw' ? 'edit' : tool))"
            >
              <span class="idx">{{ i === 0 ? "起" : "#" + (i + 1) }}</span>
              <template v-if="i === selVertex && tool === 'edit'">
                <input class="co" type="number" :value="Math.round(p[0])" @click.stop
                  @change="editVertexCoord(i, 0, $event)" />
                <input class="co" type="number" :value="Math.round(p[1])" @click.stop
                  @change="editVertexCoord(i, 1, $event)" />
              </template>
              <code v-else>{{ Math.round(p[0]) }}, {{ Math.round(p[1]) }}</code>
              <button class="x" @click.stop="removeVertex(i)">✕</button>
            </li>
            <li v-if="!path.length" class="empty">還沒有點</li>
          </ol>
          <div v-if="selVertex !== null" class="point-editor">
            <div class="point-actions">
              <button v-if="selVertex !== 0" @click="setStart(selVertex)">設為起點</button>
              <button @click="reversePath">反轉方向</button>
              <button class="danger" @click="removeVertex(selVertex)">刪除此點</button>
            </div>
          </div>
        </template>

      </aside>
    </div>
  </div>
</template>

<style scoped src="./MapEditorView.css"></style>
<style scoped src="./MapEditorPanel.css"></style>
