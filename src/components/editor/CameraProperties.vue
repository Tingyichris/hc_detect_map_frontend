<script setup lang="ts">
import { computed } from "vue";
import { seatLabel } from "@/api/tables";
import { useEditor } from "./useEditorContext";

const { state, edits, io, tables, tableSeats, seatsUnavailable } = useEditor();
const { selCamObj: camera, cameras, cameraSources, dupIds, tool } = state;

// Sources another camera of this map already uses, on any of its tracks.
const boundElsewhere = computed(() => {
  const others = [
    ...cameras.value,
    ...io.library.tracks.value.filter((track) => track.id !== io.library.trackId.value).flatMap((track) => track.cameras),
  ].filter((other) => other !== camera.value);
  return new Set(others.map((other) => other.source_id).filter(Boolean));
});
// Online and free sources, plus the one this camera already uses even if it went offline.
const sources = computed(() => cameraSources.value.filter((source) =>
  source.source_id === camera.value?.source_id
  || (source.state === "online" && !boundElsewhere.value.has(source.source_id))));
const piGroups = computed(() => [...new Set(sources.value.map((source) => source.pi_id || "舊版"))]);
const unknownTable = computed(() =>
  camera.value?.table_id && !tableSeats.value.some((seat) => seat.code === camera.value?.table_id));
</script>

<template>
  <div v-if="camera" class="me-props">
    <header><h4>鏡頭 {{ camera.id }}</h4><button type="button" class="me-link me-danger" @click="edits.removeCamera(camera.id)">刪除</button></header>
    <label class="me-field"><span>鏡頭編號</span>
      <input :value="camera.id" @change="edits.renameCam(camera, $event)" />
      <small v-if="dupIds.has(camera.id)" class="me-warn">編號重複，請改成不同的名稱。</small>
    </label>
    <label class="me-field"><span>實體來源鏡頭</span>
      <select v-model="camera.source_id">
        <option :value="undefined">尚未指定</option>
        <optgroup v-for="pi in piGroups" :key="pi" :label="pi">
          <option v-for="source in sources.filter((item) => (item.pi_id || '舊版') === pi)" :key="source.source_id" :value="source.source_id">
            {{ source.camera_id }}{{ source.state === "online" ? "" : "（離線）" }}
          </option>
        </optgroup>
      </select>
      <small>只列出在線、而且還沒被其他鏡頭使用的來源。</small>
    </label>
    <label class="me-field"><span>鏡頭用途</span>
      <select :value="camera.role" @change="edits.setRole(camera, $event)">
        <option value="table">桌邊鏡頭</option>
        <option value="source">出餐口鏡頭</option>
      </select>
    </label>
    <label v-if="camera.role === 'table'" class="me-field"><span>桌號</span>
      <select :value="camera.table_id ?? ''" @change="tables.bindTable(($event.target as HTMLSelectElement).value)">
        <option value="">選擇桌位</option>
        <option v-if="unknownTable" :value="camera.table_id">{{ camera.table_id }}（未登記）</option>
        <option v-for="seat in tableSeats" :key="seat.id" :value="seat.code">{{ seatLabel(seat) }}</option>
      </select>
      <small v-if="seatsUnavailable" class="me-warn">無法載入桌位，已保留既有設定。</small>
    </label>
    <div class="me-field"><span>轉彎點</span>
      <div class="me-inline">
        <b>{{ camera.turn_point_px ? "已設定" : "未設定" }}</b>
        <button type="button" :class="{ on: tool === 'turn' }" @click="tool = 'turn'">設定</button>
        <button v-if="camera.turn_point_px" type="button" @click="edits.clearTurnPoint(camera.id)">清除</button>
      </div>
      <small>軌道在這台鏡頭之後轉彎離開桌邊時才需要；轉彎後到下一台鏡頭之間不算任何桌的拿取。</small>
    </div>
    <p v-if="camera.span_auto" class="me-note">
      視野範圍是自動預設的，請拖曳兩端確認實際範圍。
      <button type="button" @click="edits.confirmSpan(camera.id)">範圍正確</button>
    </p>
  </div>
</template>
