<script setup lang="ts" vapor>
import { computed, onMounted, ref, shallowRef } from 'vue'
import BaseIcon from './BaseIcon.vue'
import ItemFilter from './ItemFilter.vue'
import CharacterRoster from './CharacterRoster.vue'
import { canLink, classColors, classIcon, fullName, type Profile } from './roster'
import { fallbackIcon, imageUrl } from './catalog'
import { trackedDrop } from './acquisition'
import { count, units } from './odds'
import { editChecklist, PlanError, readChecklist, storageError, type LoadedPlan, type SavedPlan } from './plans'
import { sourceLabel } from './sources'
import {
  currentWeekly, isRegion, nextReset, regions, remainingOdds, weeklyRows, weeklyTotal, weekStart,
  type Region, type WeeklyEdit,
} from './weekly'

const props = defineProps<{ saved: SavedPlan, now: number }>()
const emit = defineEmits<{ changed: [plan: SavedPlan], busy: [value: boolean, failed?: boolean], back: [], history: [], obtain: [] }>()
const plan = shallowRef<LoadedPlan>()
const region = ref<Region>()
const options = Object.entries(regions)
const error = ref('')
const page = ref(0)
const list = ref<HTMLElement>()
const saving = ref(0)
// KEEP: a reset or another slot's save can redraw the roster while a name is
// being typed. Preserve that draft until commit. See verifyObtained.
const nameDrafts = ref<Record<number, string>>({})
const picking = ref<number>()
const replacing = shallowRef<{ profile?: Profile }>()
const rows = computed(() => plan.value ? weeklyRows(plan.value) : [])
const progress = computed(() => {
  const saved = plan.value?.saved.weekly
  return saved && currentWeekly(saved, props.now)
})
const summary = computed(() => plan.value && weeklyTotal(plan.value, props.now))
const size = computed(() => Math.max(1, Math.min(6, Math.floor(12 / rows.value.length))))
const pages = computed(() => Math.ceil((plan.value?.schedule.characters ?? 0) / size.value))
const characters = computed(() => {
  const first = page.value * size.value + 1
  const last = Math.min(first + size.value - 1, plan.value?.schedule.characters ?? 0)
  return Array.from({ length: last - first + 1 }, (_, index) => {
    const slot = first + index
    const name = progress.value?.names[slot] ?? ''
    const label = name || 'Character ' + slot
    const bosses = rows.value.map(row => {
      const completed = progress.value?.counts[slot + ':' + row.key] ?? 0
      const boss = row.source?.boss ?? 'Custom run'
      const detail = row.source ? sourceLabel(row.source) : plan.value?.saved.item.name
      return { ...row, completed, boss, detail, label: boss + ' for ' + label + ', ' + detail }
    })
    return { slot, name, label, profile: progress.value?.profiles?.[slot], bosses, ...remainingOdds(bosses) }
  })
})
const reset = computed(() => region.value && nextReset(region.value, props.now))
const localReset = computed(() => reset.value && new Intl.DateTimeFormat('en-GB', {
  weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZoneName: 'short',
}).format(reset.value))

async function refresh() {
  const data = await readChecklist(props.saved.name)
  plan.value = data.plan
  region.value = data.region
  emit('changed', data.plan.saved)
}

async function commit(edit: WeeklyEdit) {
  const current = plan.value
  const selected = region.value ?? (edit.kind === 'region' ? edit.region : undefined)
  if (!current || !selected) return
  saving.value++
  emit('busy', true)
  error.value = ''
  try {
    const updated = await editChecklist(current.saved, selected, edit)
    plan.value = updated
    region.value = updated.saved.weekly?.region
    emit('changed', updated.saved)
  } catch (reason) {
    error.value = reason instanceof PlanError ? reason.message : storageError
    try { await refresh() } catch { plan.value = undefined }
  } finally {
    saving.value--
    if (!saving.value) emit('busy', false, !!error.value)
  }
}

function chooseRegion(value: string) {
  if (isRegion(value) && value !== region.value) commit({ kind: 'region', region: value })
}
function setCount(slot: number, key: string, value: number) {
  if (region.value) commit({ kind: 'count', slot, key, value, week: weekStart(region.value, props.now) })
}
function step(slot: number, key: string, delta: 1 | -1) {
  if (region.value) commit({ kind: 'step', slot, key, delta, week: weekStart(region.value, props.now) })
}
async function rename(slot: number, event: Event) {
  const input = event.target as HTMLInputElement
  const name = input.value.trim()
  nameDrafts.value[slot] = name
  await commit({ kind: 'name', slot, name })
  if (nameDrafts.value[slot] === name) delete nameDrafts.value[slot]
}
function turn(delta: number) {
  page.value += delta
  list.value?.scrollTo(0, 0)
}

const chosen = computed(() => characters.value.find(row => row.slot === picking.value))
async function assign(profile?: Profile) {
  const row = chosen.value
  if (!row || saving.value) return
  if (row.done && !replacing.value && (!profile || !canLink(row.name, profile))) {
    replacing.value = { profile }
    return
  }
  await commit({ kind: 'assign', slot: row.slot, profile })
  picking.value = undefined
  replacing.value = undefined
}

onMounted(async () => {
  try { await refresh() } catch (reason) {
    error.value = reason instanceof PlanError ? reason.message : storageError
  }
})
</script>

<template>
  <div v-if="replacing && chosen" class="character-book">
    <h3>Change character</h3>
    <p>Keep {{ chosen.label }}’s kills in history and switch this slot to {{ replacing.profile ? fullName(replacing.profile) : 'a typed name' }}? Only the selected character’s kills will count toward this slot.</p>
    <div class="member-actions">
      <button type="button" class="game-button" @click="replacing = undefined">Cancel</button>
      <button type="button" class="game-button" @click="assign(replacing.profile)">Switch character</button>
    </div>
  </div>
  <CharacterRoster v-else-if="chosen" picking :character-slot="chosen.slot" :current="chosen.profile" :suggestion="chosen.profile ? '' : chosen.name"
    :assigned="progress?.profiles" @busy="emit('busy', $event)" @select="assign" @cancel="picking = undefined" />
  <div v-else class="checklist">
    <template v-if="plan && summary">
      <div class="weekly-heading flex items-center gap-3">
        <img :src="imageUrl(plan.saved.item)" class="item-icon" alt="" width="42" height="42" referrerpolicy="no-referrer" @error="fallbackIcon">
        <div class="min-w-0 flex-1">
          <h3>{{ plan.saved.name }}</h3>
          <span class="muted" v-if="plan.saved.item.name !== plan.saved.name">{{ plan.saved.item.name }}</span>
          <span class="muted block" v-if="trackedDrop(plan.saved.item)">{{ trackedDrop(plan.saved.item) }}</span>
        </div>
        <div class="weekly-tally" :class="{ complete: summary.done === summary.total }">
          <strong>{{ count(summary.done) }} / {{ count(summary.total) }}</strong>
          <small>{{ summary.done === summary.total ? 'Complete' : 'This week' }}</small>
        </div>
      </div>
      <div class="week-meter" aria-hidden="true"><div :style="{ transform: 'scaleX(' + summary.done / summary.total + ')' }"></div></div>
      <div class="remaining-odds" role="status" aria-atomic="true">
        <div>Remaining chance this week
          <small>{{ summary.done === summary.total ? 'No planned kills left' : units(summary.total - summary.done, 'kill') + ' left' }}</small>
        </div>
        <strong>{{ summary.chance }}</strong>
      </div>
      <div class="week-options">
        <div>
          <span class="field-label block">WoW region</span>
          <ItemFilter id="wow-regions" label="WoW region" placeholder="Choose region" :options="options"
            :model-value="region ?? ''" @update:model-value="chooseRegion" />
        </div>
        <div v-if="reset" class="reset-time">
          <strong>Next reset</strong>
          <time :datetime="new Date(reset).toISOString()">{{ localReset }}</time>
        </div>
        <p v-else class="muted">Choose your realm’s region to start tracking. This browser remembers your choice.</p>
      </div>
      <div class="source-scroll roster" ref="list" :inert="!region">
        <section v-for="character in characters" :key="character.slot" :aria-label="character.label">
          <div class="roster-head flex items-center gap-2">
            <button type="button" class="pick-member" :class="{ linked: character.profile }"
              :aria-label="'Choose from roster for character ' + character.slot" title="Choose from roster"
              @click="picking = character.slot">
              <template v-if="character.profile">
                <img :src="classIcon(character.profile.className)" alt="" width="32" height="32">
                <span><strong :style="{ color: classColors[character.profile.className] }">{{ character.profile.name }}</strong>
                  <small>{{ character.profile.realm }} · {{ character.profile.className }}</small></span>
              </template>
              <template v-else><BaseIcon name="roster" />Roster</template>
            </button>
            <label v-if="!character.profile" class="relative min-w-0 flex-1">
              <input class="inset w-full" type="text" autocomplete="off" :aria-label="'Name for character ' + character.slot"
                :value="nameDrafts[character.slot] ?? character.name" :placeholder="'Character ' + character.slot"
                @input="nameDrafts[character.slot] = ($event.target as HTMLInputElement).value"
                @change="rename(character.slot, $event)" @keydown.enter.prevent="($event.target as HTMLInputElement).blur()">
              <BaseIcon name="edit" />
            </label>
            <div class="character-tally" :class="{ complete: character.done === character.total }">
              <span>{{ character.done }} / {{ character.total }}</span>
              <small><span class="personal-chance">{{ character.chance }}</span> chance<span class="sr-only">&nbsp;from the remaining kills for {{ character.label }}</span></small>
            </div>
          </div>
          <div v-for="row in character.bosses" :key="row.key" class="boss-row" :class="{ cleared: row.completed === row.runs }">
            <label class="toggle flex items-center min-w-0">
              <input type="checkbox" :aria-label="row.label" :checked="row.completed === row.runs"
                :indeterminate="row.completed > 0 && row.completed < row.runs"
                @change="setCount(character.slot, row.key, ($event.target as HTMLInputElement).checked ? row.runs : 0)">
              <span class="encounter"><strong>{{ row.boss }}</strong><span>{{ row.detail }}</span></span>
            </label>
            <div v-if="row.runs > 1" class="run-count flex items-center">
              <button type="button" class="minus" :aria-label="'Remove one kill of ' + row.label" :disabled="!row.completed"
                @click="step(character.slot, row.key, -1)"></button>
              <span>{{ row.completed }} / {{ row.runs }}</span>
              <button type="button" class="plus" :aria-label="'Add one kill of ' + row.label" :disabled="row.completed === row.runs"
                @click="step(character.slot, row.key, 1)"></button>
            </div>
          </div>
        </section>
      </div>
      <div v-if="pages > 1" class="paging flex items-center justify-center gap-2">
        <button type="button" class="previous" aria-label="Previous characters" :disabled="!page" @click="turn(-1)"></button>
        <span>{{ characters[0].slot }}–{{ characters[characters.length - 1].slot }} of {{ units(plan.schedule.characters, 'character') }}</span>
        <button type="button" class="next" aria-label="More characters" :disabled="page + 1 === pages" @click="turn(1)"></button>
      </div>
    </template>
    <p v-else-if="!error" role="status">Loading checklist</p>
    <p v-if="error" role="alert" class="error">{{ error }}</p>
    <div class="week-foot checklist-actions flex items-center justify-between gap-2">
      <button type="button" class="game-button" :disabled="!plan" aria-label="Record obtained item" @click="emit('obtain')">Mark as obtained</button>
      <button type="button" class="game-button" :disabled="!plan" @click="emit('history')">Kill history</button>
      <button type="button" class="game-button" aria-label="Back to My plans" @click="emit('back')">My plans</button>
    </div>
  </div>
</template>
