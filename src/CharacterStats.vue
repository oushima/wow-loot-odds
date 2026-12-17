<script setup lang="ts" vapor>
import { ref, watch } from 'vue'
import BaseIcon from './BaseIcon.vue'
import type { CharacterPage } from './characters'
import { count, units } from './odds'
import { classColors } from './roster'

const props = defineProps<{ data: CharacterPage, busy: boolean }>()
defineEmits<{ page: [number] }>()
const expanded = ref<number>()
const scroll = ref<HTMLElement>()
const decimal = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 })
const number = (n: number) => n > 0 && n < 0.01 ? '<0.01' : decimal.format(n)
const multiple = (n: number | null) => n === null ? '—' : number(n) + '×'
watch(() => props.data, () => {
  expanded.value = undefined
  scroll.value?.scrollTo(0, 0)
})
</script>

<template>
  <div class="character-stats">
    <template v-if="data.total">
      <div v-if="data.leaders && !data.page" class="drop-record roster-winner">
        <div class="flex items-center gap-2"><BaseIcon name="trophy" />{{ data.leaders === 1 ? 'Luckiest character' : 'Tied for luckiest' }}</div>
        <strong>{{ data.leaders === 1 ? data.rows[0].name : units(data.leaders, 'character') }}</strong>
        <span>{{ multiple(data.rows[0].score) }} expected</span>
      </div>
      <p v-else-if="!data.leaders" class="muted">No character has a win with enough data to rank yet.</p>
      <div ref="scroll" class="source-scroll character-scroll">
        <table class="character-table">
          <caption class="sr-only">Completed farms by character, highest luck first</caption>
          <thead>
            <tr><th scope="col">Character</th><th scope="col">Attempts</th><th scope="col">Items</th><th scope="col">Luck</th></tr>
          </thead>
          <tbody v-for="(row, i) in data.rows" :key="i">
            <tr class="character-row" :class="{ leader: row.leader }" @click="expanded = expanded === i ? undefined : i">
              <th scope="row">
                <button type="button" :aria-expanded="expanded === i" :aria-label="'Stats for ' + row.name">
                  <BaseIcon name="right" />
                  <span v-if="row.profile" :style="{ color: classColors[row.profile.className] }">
                    {{ row.profile.name }}<small class="block muted">{{ row.profile.realm }} · {{ row.profile.className }}</small>
                  </span>
                  <span v-else>{{ row.name }}</span>
                </button>
              </th>
              <td>{{ count(row.attempts) }}</td>
              <td>{{ count(row.items) }}</td>
              <td>{{ multiple(row.score) }}</td>
            </tr>
            <tr v-if="expanded === i" class="character-detail">
              <td colspan="4">
                <template v-if="row.score !== null">
                  {{ units(row.ratedItems, 'item') }} obtained vs {{ number(row.expected) }} expected across {{ units(row.ratedAttempts, 'rated attempt') }}.
                </template>
                <template v-else>No eligible rolls for a luck comparison.</template>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div v-if="data.pages > 1" class="paging flex items-center justify-center gap-2">
        <button type="button" class="previous" aria-label="Previous characters" :disabled="busy || !data.page" @click="$emit('page', data.page - 1)"></button>
        <span>Page {{ data.page + 1 }} of {{ count(data.pages) }}</span>
        <button type="button" class="next" aria-label="More characters" :disabled="busy || data.page + 1 === data.pages" @click="$emit('page', data.page + 1)"></button>
      </div>
      <p class="muted">Luck is items won divided by expected drops. Each 10% attempt adds 0.1 expected drops.</p>
      <p v-if="data.estimated" class="muted">Saved rates fill in {{ units(data.estimated, 'unlogged attempt') }} on solo farms.</p>
      <p v-if="data.unassigned" class="muted unassigned">{{ units(data.unassigned, 'attempt') }} without a known character.</p>
      <p v-if="data.extra" class="muted">The checklist includes {{ units(data.extra, 'attempt') }} beyond reported totals.</p>
      <p v-if="data.excluded" class="muted">Luck excludes {{ units(data.excluded, 'plan') }} with incomplete history or inconsistent rates.</p>
    </template>
    <p v-else class="empty">Mark an item as obtained to see your character stats.</p>
    <p v-if="data.skipped" class="error" role="alert">Skipped {{ units(data.skipped, 'unreadable plan') }}.</p>
  </div>
</template>
