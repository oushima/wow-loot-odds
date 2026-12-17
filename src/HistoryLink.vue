<script setup lang="ts" vapor>
import { computed } from 'vue'
import BaseIcon from './BaseIcon.vue'
import { legacyWeek, totals } from './history'
import { units, weeklyPercent } from './odds'
import type { LoadedPlan, SavedPlan } from './plans'

const props = defineProps<{ plan: LoadedPlan, disabled?: boolean }>()
const emit = defineEmits<{ open: [saved: SavedPlan] }>()
const stats = computed(() => {
  const log = props.plan.saved.log
  return log ? totals(log.latest, log.before) : totals(legacyWeek(props.plan))
})
</script>

<template>
  <button type="button" class="track-plan past-link" :aria-label="'Kill history for ' + plan.saved.name"
    :disabled="disabled" aria-haspopup="dialog" @click="emit('open', plan.saved)">
    <BaseIcon name="history" />Kill history
    <span>{{ units(stats.attempts, 'attempt') }} · {{ weeklyPercent(stats.logMiss, 1) }}</span>
    <BaseIcon name="right" />
  </button>
</template>
