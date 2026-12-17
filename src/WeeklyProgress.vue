<script setup lang="ts" vapor>
import BaseIcon from './BaseIcon.vue'
import type { weeklyTotal } from './weekly'

defineProps<{ summary: ReturnType<typeof weeklyTotal> }>()
</script>

<template>
  <span class="weekly-progress">
    <span class="flex items-center gap-1"><BaseIcon name="checklist" />Weekly checklist</span>
    <span>{{ summary.done }} / {{ summary.total }}</span>
    <small>Remaining chance this week</small>
    <strong>{{ summary.chance }}</strong>
  </span>
</template>
