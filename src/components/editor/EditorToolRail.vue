<script setup lang="ts">
import { TOOLS } from "./editorTypes";
import { useEditor } from "./useEditorContext";

const { state, pointer, tables, ops } = useEditor();
const { tool, path, closed } = state;
</script>

<template>
  <nav class="me-rail" aria-label="地圖工具">
    <h3>工具</h3>
    <button
      v-for="item in TOOLS.filter((entry) => entry.rail !== false)" :key="item.id" type="button"
      :class="{ on: tool === item.id }" :title="`${item.label}（${item.key.toUpperCase()}）`"
      @click="tool = item.id">
      <i aria-hidden="true">{{ item.icon }}</i>{{ item.label }}
    </button>
    <button
      v-if="tool === 'draw'" type="button" class="me-finish"
      :disabled="path.length < (closed ? 3 : 2)" @click="pointer.finishDraw">
      ✓ 完成描繪
    </button>
    <h3>一鍵操作</h3>
    <button type="button" @click="tables.autoNumber"><i aria-hidden="true">⇄</i>一鍵編桌號</button>
    <button type="button" @click="tables.clearNumbers"><i aria-hidden="true">⌫</i>一鍵清除桌號</button>
    <button type="button" @click="ops.resetView"><i aria-hidden="true">◎</i>回到中心</button>
  </nav>
</template>
