<script setup lang="ts" vapor>
import { computed, ref } from 'vue'
import BaseIcon from './BaseIcon.vue'
import { compareLuck } from './luck'
import { units } from './odds'
import type { LoadedPlan } from './plans'
import { weeklyRows } from './weekly'

const props = defineProps<{ plan: LoadedPlan, cumulative?: string, descriptionId?: string }>()
const result = computed(() => compareLuck(props.plan))
const route = computed(() => {
  const rows = weeklyRows(props.plan)
  const names = new Map<string, number>()
  for (const { source } of rows) {
    if (source) names.set(source.boss, (names.get(source.boss) ?? 0) + 1)
  }
  return rows.map(({ key, runs, rate, source }) => {
    const boss = source && names.get(source.boss) === 1 ? source.boss
      : source ? source.boss + ' (' + source.modes.join(' / ') + ')' : 'Custom run'
    return { key, runs, rate, boss }
  })
})
const expanded = ref(false)
</script>

<template>
  <template v-if="result">
    <span v-if="cumulative === undefined" :id="descriptionId" class="luck-preview">
      <span class="muted block">{{ result.actual }} {{ result.actual === '1' ? 'attempt' : 'attempts' }} · {{ result.expected === '—' ? 'No estimate' : result.expected + ' expected' }}</span>
      <span class="luck-label" :class="result.tone">{{ result.label }}<template v-if="result.difference"> · {{ result.difference }}</template></span>
    </span>
    <div v-else class="luck-report">
      <dl class="lifetime comparison">
        <div><dt>Actual attempts</dt><dd>{{ result.actual }}</dd></div>
        <div><dt>Expected attempts</dt><dd>{{ result.expected }}</dd></div>
        <div><dt>Cumulative chance</dt><dd>{{ cumulative }}</dd></div>
      </dl>
      <button class="luck-toggle" type="button" :aria-expanded="expanded" aria-controls="luck-explanation"
        @click="expanded = !expanded">
        <span class="luck-label" :class="result.tone">{{ result.label }}<template v-if="result.difference"> · {{ result.difference }}</template></span>
        <BaseIcon name="down" />
      </button>
      <div v-show="expanded" id="luck-explanation" class="muted">
        <p v-if="route.length === 1">At {{ route[0].rate }}% per attempt, {{ route[0].rate === 0
          ? 'there is no finite average wait.'
          : 'the average is 100 ÷ ' + route[0].rate + ' including the winning kill.' }}</p>
        <template v-else>
          <p>The average assumes you repeat these kills in order until the item drops.</p>
          <ol>
            <li v-for="row in route" :key="row.key">
              {{ row.boss }} · {{ units(row.runs, 'attempt') }} at {{ row.rate }}%
            </li>
          </ol>
        </template>
        <p>Luck compares your total to the saved plan’s average.</p>
      </div>
    </div>
  </template>
</template>
