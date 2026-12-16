<script setup lang="ts" vapor>
const paths = {
  book: 'M12 6C9 4 5 4 2 4v15c3 0 7 0 10 2 3-2 7-2 10-2V4c-3 0-7 0-10 2v15',
  swords: 'M14 17 2 5V2h3l12 12M14 18l4-4m-2 2 6 6M10 7l5-5h3v3l-5 5M8 13l-3 3m-2-2 5 5m-2-2-4 4',
  reset: 'M3 11a9 9 0 1 1 3 8M3 4v7h7',
  down: 'm6 9 6 6 6-6',
  left: 'm15 6-6 6 6 6',
  right: 'm9 6 6 6-6 6',
  close: 'M6 6l12 12M18 6 6 18',
  info: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Zm0-6v-5m0-4v.4',
  link: 'M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.6 1.6M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.6-1.6',
  chart: 'M3 3v18h18M6 15l4-5 4 3 7-9',
  table: 'M3 4h18v16H3zM3 9h18M3 14.5h18M10 9v11',
  check: 'm4 12 5 5L20 6',
  external: 'M7 17 19 5M8 5h11v11',
  dice: 'M12 2 2 8v9l10 5 10-5V8L12 2zm0 20V13L2 8m10 5 10-5M12 7v.5M7 14v.5M16 17v.5M19 13v.5',
}
defineProps<{ name: keyof typeof paths }>()
</script>

<template>
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path :d="paths[name]" />
  </svg>
</template>
