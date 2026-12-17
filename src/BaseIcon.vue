<script setup lang="ts" vapor>
const paths = {
  bookmark: 'M6 3h12v18l-6-4-6 4z',
  roster: 'M15 20v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2m20 0v-2a5 5 0 0 0-4-5M8.5 3a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7M16 3a3.5 3.5 0 0 1 0 7',
  trophy: 'M6 3h12v5c0 5-3 7-6 7s-6-2-6-7zM6 5H2c0 5 2 7 5 7m11-7h4c0 5-2 7-5 7m-5 3v6m-5 0h10',
  history: 'M3 11a9 9 0 1 1 2.5 7.3M3 5v6h6m3-4v5l3 2',
  checklist: 'M3 6l2 2 4-5m3 3h9M3 13l2 2 4-5m3 3h9M3 20l2 2 4-5m3 3h9',
  download: 'M12 3v12m-5-5 5 5 5-5M3 15v5h18v-5',
  upload: 'M12 15V3m-5 5 5-5 5 5M3 15v5h18v-5',
  edit: 'm15 5 4 4m-16 12 5-1L21 7a2.8 2.8 0 0 0-4-4L4 16z',
  trash: 'M3 6h18M9 6V3h6v3m-10 0 1 15h12l1-15M10 10v7m4-7v7',
  down: 'm6 9 6 6 6-6',
  left: 'm15 6-6 6 6 6',
  right: 'm9 6 6 6-6 6',
  info: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Zm0-6v-5m0-4v.4',
  link: 'M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.6 1.6M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.6-1.6',
  chart: 'M3 3v18h18M6 15l4-5 4 3 7-9',
  table: 'M3 4h18v16H3zM3 9h18M3 14.5h18M10 9v11',
  external: 'M7 17 19 5M8 5h11v11',
}
defineProps<{ name: keyof typeof paths }>()
</script>

<template>
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path :d="paths[name]" />
  </svg>
</template>
