<script setup lang="ts">
const paths = {
  dashboard: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  orders: "M5 3h14v18l-3-2-4 2-4-2-3 2z M8 8h8 M8 12h8",
  plates: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0z",
  tables: "M3 6h18v4H3z M6 10v10 M18 10v10",
  map: "M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3z M9 3v15 M15 6v15",
  camera: "M3 6h12v12H3z M15 10l6-3v10l-6-3",
  review: "M6 3h12a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z M8 12l3 3 5-6",
  logs: "M4 4h16v16H4z M8 9h8 M8 13h8 M8 17h5",
  help: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5V14 M12 17.5v.01",
  staff: "M15 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0z M3 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1 M17 4a4 4 0 0 1 0 8 M20 15a5 5 0 0 1 2 5v1",
};
defineProps<{ name: keyof typeof paths }>();
</script>

<template>
  <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
    <path :d="paths[name]" />
  </svg>
</template>
