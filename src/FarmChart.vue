<script setup lang="ts" vapor>
import { computed, ref, watch } from 'vue'
import { count, totalAttempts, weeklyChance, weeklyPercent, type Forecast } from './odds'
import BaseIcon from './BaseIcon.vue'

const props = defineProps<{ plan: Forecast }>()
const table = ref(false)
const page = ref(0)
const pageSize = 5
const pages = computed(() => Math.ceil(props.plan.weeks / pageSize))
const rows = computed(() => {
  const offset = page.value * pageSize
  return Array.from({ length: Math.min(pageSize, props.plan.weeks - offset) }, (_, i) => offset + i + 1)
})
const hover = ref<number | null>(null)
const cursor = computed(() => hover.value ?? props.plan.weeks)
const x = computed(() => cursor.value / props.plan.weeks * 100)
const y = (week: number) => 100 * (1 - weeklyChance(props.plan.logMiss, week))

watch(() => props.plan, () => {
  page.value = 0
  hover.value = null
})

const ticks = computed(() => {
  const sections = Math.min(4, props.plan.weeks)
  return Array.from({ length: sections + 1 }, (_, i) => Math.round(i * props.plan.weeks / sections))
})

const path = computed(() => {
  const weeks = props.plan.weeks
  const samples = Math.min(weeks, 200)
  let d = 'M0 100'
  let last = 0
  for (let i = 1; i <= samples; i++) {
    // Sample closer to the origin for long plans with a steep early rise.
    const week = weeks === samples ? i : Math.max(1, Math.round(weeks * (i / samples) ** 3))
    if (week === last) continue
    last = week
    const height = y(week)
    d += ' L' + (week / weeks * 100) + ' ' + height
    if (height < 0.001) return d + ' L100 0'
  }
  return d
})

function inspect(event: PointerEvent) {
  const bounds = (event.currentTarget as HTMLElement).getBoundingClientRect()
  const fraction = Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width))
  hover.value = Math.round(fraction * props.plan.weeks)
}

function leave(event: PointerEvent) {
  // KEEP: lifting a finger sends pointerleave. The touch test checks the week stays visible.
  if (event.pointerType === 'mouse') hover.value = null
}

function move(event: KeyboardEvent) {
  const week = cursor.value
  const keys: Record<string, number> = {
    ArrowLeft: week - 1, ArrowDown: week - 1, ArrowRight: week + 1, ArrowUp: week + 1,
    Home: 0, End: props.plan.weeks,
  }
  if (Object.hasOwn(keys, event.key)) {
    event.preventDefault()
    hover.value = Math.min(props.plan.weeks, Math.max(0, keys[event.key]))
  }
}
</script>

<template>
  <div class="history">
    <div class="flex items-center justify-between gap-2">
      <h2>Chance over time</h2>
      <div class="modes flex" role="group" aria-label="View results">
        <button aria-label="Chart" title="Chart" :aria-pressed="!table" @click="table = false"><BaseIcon name="chart" /></button>
        <button aria-label="Weekly table" title="Weekly table" :aria-pressed="table" @click="table = true"><BaseIcon name="table" /></button>
      </div>
    </div>
    <div class="graph" :inert="table">
      <div class="plot" role="slider" tabindex="0" aria-label="Inspect week"
        :aria-valuenow="cursor" :aria-valuemax="plan.weeks" aria-valuemin="0"
        :aria-valuetext="'Week ' + cursor + ', ' + weeklyPercent(plan.logMiss, cursor)"
        @keydown="move" @blur="hover = null" @focus="hover = cursor"
        @pointerdown="inspect" @pointermove="inspect" @pointerleave="leave">
        <div v-for="tick in [0, 25, 50, 75, 100]" :key="tick" class="gridline" :style="{ bottom: tick + '%' }">
          <span>{{ tick }}%</span>
        </div>
        <div v-for="tick in ticks" :key="tick" class="tick" :style="{ left: tick / plan.weeks * 100 + '%' }">
          {{ count(tick) }}
        </div>
        <svg class="curve" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id="fill" x1="0" y1="0" x2="0" y2="1">
              <stop stop-color="currentColor" stop-opacity=".44" />
              <stop offset="1" stop-color="currentColor" stop-opacity=".03" />
            </linearGradient>
          </defs>
          <path :d="path + ' L100 100Z'" fill="url(#fill)" />
          <path :d="path" stroke="currentColor" fill="none" stroke-width="2.6" stroke-linejoin="round" vector-effect="non-scaling-stroke" />
        </svg>
        <div class="cursor" :style="{ left: x + '%', top: y(cursor) + '%' }">
          <div v-if="hover !== null" class="tip" :class="{ flip: x > 50, below: y(cursor) < 33 }">
            Week {{ count(cursor) }}<br>{{ weeklyPercent(plan.logMiss, cursor) }}
          </div>
        </div>
      </div>
      <div class="text-center">Weeks</div>
    </div>
    <div class="weekly" :inert="!table">
      <table class="w-full">
        <caption class="sr-only">Cumulative drop chance by week</caption>
        <thead><tr><th>Week</th><th>{{ plan.multiple ? 'Kills' : 'Runs' }}</th><th>At least one</th><th>None</th></tr></thead>
        <tbody>
          <tr v-for="week in rows" :key="week">
            <td>{{ count(week) }}</td><td>{{ count(totalAttempts(plan.attempts, week)) }}</td>
            <td>{{ weeklyPercent(plan.logMiss, week) }}</td><td>{{ weeklyPercent(plan.logMiss, week, true) }}</td>
          </tr>
        </tbody>
      </table>
      <div class="flex items-center justify-center gap-3">
        <button aria-label="First weeks" :disabled="page === 0" @click="page = 0">First</button>
        <button aria-label="Previous weeks" :disabled="page === 0" @click="page--"><BaseIcon name="left" /></button>
        <span>{{ count(page + 1) }} / {{ count(pages) }}</span>
        <button aria-label="Next weeks" :disabled="page + 1 >= pages" @click="page++"><BaseIcon name="right" /></button>
        <button aria-label="Last weeks" :disabled="page + 1 >= pages" @click="page = pages - 1">Last</button>
      </div>
    </div>
  </div>
</template>
