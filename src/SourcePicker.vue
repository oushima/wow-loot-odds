<script setup lang="ts" vapor>
import { computed, ref } from 'vue'
import { forecast, parseCount, parseRate, units, weeklyPercent, type Kill } from './odds'
import { conflicts, sourceLabel, type Source } from './sources'
import { editions, type Item } from './catalog'
import { trackedDrop } from './acquisition'
import QuantityField from './QuantityField.vue'

const props = defineProps<{
  item: Item
  choices: Source[]
  single?: Source
  rate: string
  characters: string
  saved: Kill[]
}>()
const emit = defineEmits<{
  single: [source: Source, rate: string, characters: string, runs?: string]
  multiple: [entries: Kill[], characters: string]
  cancel: []
}>()

// Keep edits local until Apply. Each boss starts at one weekly kill per character.
const characterInput = ref(props.characters)
const characterCount = computed(() => parseCount(characterInput.value))
const rows = ref(props.choices.map(source => {
  const saved = props.saved.find(entry => entry.key === source.key)
  const single = !props.saved.length && props.single?.key === source.key
  return {
    source,
    selected: single || !!saved,
    rate: single ? props.rate : String(saved?.rate ?? source.rate ?? ''),
    runs: String(saved?.runs ?? 1),
    runsEdited: false,
  }
}))
const chosen = computed(() => rows.value.filter(row => row.selected))
const multiple = computed(() => chosen.value.length > 1)
const allBosses = computed(() => {
  const seen = new Set<string>()
  return rows.value.filter(({ source }) => {
    const key = source.instance + '/' + source.boss
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
})
const entries = computed(() => {
  const kills: Kill[] = []
  for (const row of chosen.value) {
    const rate = parseRate(row.rate)
    const runs = parseCount(row.runs)
    if (rate === null || runs === null) return null
    kills.push({ key: row.source.key, rate, runs })
  }
  return kills
})
const preview = computed(() => entries.value?.length && characterCount.value
  ? forecast({ item: props.item.id, weeks: 1, characters: characterCount.value, kills: entries.value }) : null)
const hasAlternatives = computed(() => rows.value.some(
  (row, index) => rows.value.slice(0, index).some(other => conflicts(row.source, other.source, props.item.edition)),
))

function toggle(index: number) {
  const row = rows.value[index]
  if (!row.selected) {
    for (const other of chosen.value) {
      if (conflicts(row.source, other.source, props.item.edition)) other.selected = false
    }
  }
  row.selected = !row.selected
}

function selectAll() {
  const included = new Set(chosen.value.map(({ source }) => source.instance + '/' + source.boss))
  for (const row of allBosses.value) {
    if (!included.has(row.source.instance + '/' + row.source.boss)) row.selected = true
  }
}

function apply() {
  const row = chosen.value[0]
  if (!row || !characterCount.value) return
  if (!multiple.value) emit('single', row.source, row.rate, characterInput.value, row.runsEdited || props.saved.length ? row.runs : undefined)
  else if (entries.value) emit('multiple', entries.value, characterInput.value)
}
</script>

<template>
  <form class="source-picker" @submit.prevent="apply">
    <div class="picker-title">{{ item.name }} <span class="muted">({{ editions[item.edition] }})</span></div>
    <p v-if="trackedDrop(item)" class="muted">{{ trackedDrop(item) }}</p>
    <QuantityField id="source-characters" label="Characters per week" v-model="characterInput" />
    <div class="source-actions flex items-center justify-between gap-2">
      <span>{{ chosen.length }} selected</span>
      <button v-if="allBosses.length > 1" type="button" class="pick-all" @click="selectAll">Select all bosses</button>
      <button type="button" :disabled="!chosen.length" @click="rows.forEach(row => row.selected = false)">Clear</button>
    </div>
    <p v-if="hasAlternatives" class="muted lockout">Use a combined estimate or individual difficulties for each boss. Choose one raid size for shared lockouts.</p>
    <div class="source-scroll">
      <div v-for="(row, index) in rows" :key="row.source.key" class="source-row" :class="{ picked: row.selected }">
        <label class="source-check toggle">
          <input type="checkbox" :checked="row.selected" @change="toggle(index)">
          <span class="encounter">
            <strong>{{ row.source.boss }}</strong>
            <span>{{ sourceLabel(row.source) }}</span>
            <small v-if="row.source.sample">{{ row.source.sample[0].toLocaleString('en-US') }} drops in {{ row.source.sample[1].toLocaleString('en-US') }} kills</small>
          </span>
          <span class="rate-choice">
            {{ parseRate(row.rate) === null ? 'Enter rate' : row.rate + '%' }}
            <small v-if="row.source.pooled">Combined</small>
          </span>
        </label>
        <div v-if="row.selected && multiple" class="source-fields">
          <label>Drop rate (%)
            <input class="inset" inputmode="decimal" autocomplete="off" placeholder="Enter rate"
              :aria-label="'Drop rate for ' + row.source.boss + ', ' + row.source.modes.join(' / ')"
              :aria-invalid="parseRate(row.rate) === null" :value="row.rate"
              @input="row.rate = ($event.target as HTMLInputElement).value">
          </label>
          <label>Kills per character
            <input class="inset" inputmode="numeric" autocomplete="off"
              :aria-label="'Weekly kills for ' + row.source.boss + ' per character, ' + row.source.modes.join(' / ')"
              :aria-invalid="parseCount(row.runs) === null" :value="row.runs"
              @input="row.runsEdited = true; row.runs = ($event.target as HTMLInputElement).value">
          </label>
        </div>
      </div>
    </div>
    <div class="selection-foot">
      <div role="status" class="muted">
        <span v-if="multiple && preview"><b>{{ weeklyPercent(preview.logMiss, 1) }}</b> per week from {{ units(preview.attempts, 'kill') }}</span>
        <span v-else-if="multiple && characterCount">Enter a rate from 0 to 100 and 1 to 99,999 eligible kills per character for each source.</span>
        <span v-else>Choose one or more eligible sources.</span>
      </div>
      <div class="flex gap-2">
        <button type="button" class="game-button" @click="emit('cancel')">Cancel</button>
        <button type="submit" class="game-button" :disabled="!characterCount || !chosen.length || (multiple && !preview)">Apply</button>
      </div>
    </div>
  </form>
</template>
