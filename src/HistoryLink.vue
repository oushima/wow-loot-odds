<script setup lang="ts" vapor>
import { computed } from 'vue'
import BaseIcon from './BaseIcon.vue'
import { legacyWeek, totals } from './history'
import { outcomeStats } from './obtained'
import { units, weeklyPercent } from './odds'
import type { LoadedPlan, SavedPlan } from './plans'

const props = defineProps<{ plan: LoadedPlan, disabled?: boolean }>()
const emit = defineEmits<{ open: [saved: SavedPlan] }>()
const stats = computed(() => {
  if (props.plan.saved.log || props.plan.saved.obtained) return outcomeStats(props.plan)
  const { attempts, logMiss } = totals(legacyWeek(props.plan))
  return { attempts, chance: weeklyPercent(logMiss, 1) }
})
</script>

<template>
  <button type="button" class="track-plan past-link" :aria-label="'Kill history for ' + plan.saved.name"
    :disabled="disabled" aria-haspopup="dialog" @click="emit('open', plan.saved)">
    <BaseIcon name="history" />Kill history
    <span>{{ plan.saved.obtained ? stats.attempts + ' logged' : units(stats.attempts, 'attempt') }} · {{ stats.chance }}</span>
    <BaseIcon name="right" />
  </button>
</template>
