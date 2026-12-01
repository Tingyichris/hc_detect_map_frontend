<script setup lang="ts">
import { computed } from "vue";
import { useEditor } from "./useEditorContext";

const { state, edits } = useEditor();
const { path, selVertex } = state;
const point = computed(() => (selVertex.value === null ? null : path.value[selVertex.value]));
</script>

<template>
  <div v-if="point && selVertex !== null" class="me-props">
    <header>
      <h4>{{ selVertex === 0 ? "起點" : `轉角 #${selVertex + 1}` }}</h4>
      <button type="button" class="me-link me-danger" @click="edits.removeVertex(selVertex)">刪除</button>
    </header>
    <div class="me-pair">
      <label class="me-field"><span>X</span>
        <input type="number" :value="Math.round(point[0])" @change="edits.editVertexCoord(selVertex, 0, $event)" />
      </label>
      <label class="me-field"><span>Y</span>
        <input type="number" :value="Math.round(point[1])" @change="edits.editVertexCoord(selVertex, 1, $event)" />
      </label>
    </div>
    <div class="me-inline">
      <button v-if="selVertex !== 0" type="button" @click="edits.setStart(selVertex)">設為起點</button>
      <button type="button" @click="edits.reversePath">反轉方向</button>
    </div>
  </div>
</template>
