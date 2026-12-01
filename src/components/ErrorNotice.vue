<script setup lang="ts">
import { watch } from "vue";
import { errorNotice } from "@/lib/errorReporting";

let timer: ReturnType<typeof setTimeout> | undefined;
watch(errorNotice, text => {
  clearTimeout(timer);
  if (text) timer = setTimeout(() => { errorNotice.value = null; }, 8000);
});
</script>

<template>
  <div v-if="errorNotice" class="error-notice" role="alert">
    <span>{{ errorNotice }}</span>
    <button type="button" aria-label="關閉" @click="errorNotice = null">×</button>
  </div>
</template>

<style scoped>
.error-notice {
  position: fixed; right: 20px; bottom: 20px; z-index: 50; max-width: min(420px, calc(100vw - 40px));
  display: flex; gap: 12px; align-items: flex-start; padding: 12px 14px;
  background: #fff4f2; color: #8a2a1d; border: 1px solid #f0c4bc; border-radius: 8px;
  box-shadow: 0 6px 20px rgb(0 0 0 / 0.12);
}
button { border: 0; background: none; color: inherit; font-size: 18px; line-height: 1; cursor: pointer; }
</style>
