<script setup lang="ts">
import { computed } from "vue";
import type { LogEntry } from "@/api/logs";
import { clock } from "@/lib/format";

const props = defineProps<{ entry: LogEntry }>();
const detail = computed(() => props.entry.detail ?? {});
const lifecycle = computed(() => {
  const { entered_at: entered, left_at: left, duration_s: duration } = detail.value;
  if (typeof left !== "number") return null;
  return { entered: typeof entered === "number" ? entered : null, left, duration };
});
const traceback = computed(() => (typeof detail.value.traceback === "string" ? detail.value.traceback : ""));
const fields = computed(() => Object.entries(detail.value).filter(([key]) => key !== "traceback"));
const show = (value: unknown) => (typeof value === "object" && value !== null ? JSON.stringify(value) : String(value ?? "—"));
</script>

<template>
  <div class="log-detail">
    <p v-if="lifecycle" class="lifecycle">
      進入 {{ lifecycle.entered === null ? "（未收到）" : clock(lifecycle.entered, true) }}
      → 離開 {{ clock(lifecycle.left, true) }}
      <strong v-if="typeof lifecycle.duration === 'number'">停留 {{ lifecycle.duration }} 秒</strong>
    </p>
    <dl>
      <template v-for="[key, value] in fields" :key="key">
        <dt>{{ key }}</dt>
        <dd>{{ show(value) }}</dd>
      </template>
    </dl>
    <pre v-if="traceback">{{ traceback }}</pre>
  </div>
</template>

<style scoped>
.log-detail { display: grid; gap: 8px; padding: 4px 0; }
.lifecycle { margin: 0; color: #24312e; }
.lifecycle strong { margin-left: 8px; color: #146c59; }
dl { display: grid; grid-template-columns: max-content 1fr; gap: 4px 14px; margin: 0; font-size: 13px; }
dt { color: #66736f; }
dd { margin: 0; word-break: break-all; }
pre { margin: 0; padding: 10px; max-height: 280px; overflow: auto; background: #1f2a27; color: #e6efec; border-radius: 6px; font-size: 12px; }
</style>
