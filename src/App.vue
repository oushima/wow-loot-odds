<script setup lang="ts" vapor>
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import PlanBook from './PlanBook.vue'
import CharacterRoster from './CharacterRoster.vue'
import WeeklyChecklist from './WeeklyChecklist.vue'
import KillHistory from './KillHistory.vue'
import FarmingStats from './FarmingStats.vue'
import ObtainItem from './ObtainItem.vue'
import HistoryLink from './HistoryLink.vue'
import WeeklyProgress from './WeeklyProgress.vue'
import { decodePlan, forgetLast, type LoadedPlan, type SavedPlan, type Snapshot } from './plans'
import { nextReset, weeklyTotal } from './weekly'
import BaseIcon from './BaseIcon.vue'
import ItemPicker from './ItemPicker.vue'
import { editions, fallbackIcon, groups, imageUrl, itemKey, itemLink, lookupTooltip, preset, type Edition, type Item } from './catalog'
import { historicalRate, matchSources, sourceLabel, sourcesFor, type Source } from './sources'
import { requestPage } from './library'
import { requiredDrop } from './acquisition'
import FarmChart from './FarmChart.vue'
import QuantityField from './QuantityField.vue'
import SourcePicker from './SourcePicker.vue'
import {
  asDraft, defaultPlan, forecast, mounts, parseCount, parsePlan, parseRate,
  periodsToReach, runsToReach, sameSchedule, scheduleFromLink, scheduleParams, targets,
  totalAttempts, units, weeklyPercent, type Kill, type Schedule,
} from './odds'

const { remembered } = defineProps<{ remembered: LoadedPlan | null }>()
const shared = scheduleFromLink(location.search)
const active = shallowRef<SavedPlan | undefined>(remembered?.saved)
let resumeName = active.value?.name
const initial = shared ?? remembered?.schedule ?? defaultPlan
function editPlan(plan: Schedule) {
  return 'kills' in plan
    ? { item: plan.item, rate: '', runs: '1', weeks: String(plan.weeks), characters: String(plan.characters) }
    : asDraft(plan)
}
const draft = ref(editPlan(initial))
const applied = ref<Schedule>(initial)
const kills = ref<Kill[]>('kills' in initial ? initial.kills : [])
const multi = computed(() => kills.value.length > 1)
const invalidSources = ref(new URLSearchParams(location.search).has('kill') && !shared)
const characters = computed(() => parseCount(draft.value.characters))
const weeklyKills = computed(() => characters.value === null ? null
  : characters.value * kills.value.reduce((sum, row) => sum + row.runs, 0))
const current = computed<Schedule | null>(() => {
  if (invalidSources.value) return null
  if (!multi.value) return parsePlan(draft.value)
  const weeks = parseCount(draft.value.weeks)
  return weeks && characters.value
    ? { item: draft.value.item, weeks, characters: characters.value, kills: kills.value } : null
})
function initialItem(key: string): Item {
  const builtIn = mounts.find(m => m.id === key)
  const [version, id] = key.includes(':') ? key.split(':') : ['retail', key]
  return {
    id, name: builtIn?.name ?? (key === 'custom' ? 'Custom item' : 'Item #' + id),
    quality: builtIn ? 4 : 1, group: builtIn ? 'mount' : '', icon: '', edition: version as Edition,
  }
}
const selected = ref(remembered?.saved.item ?? initialItem(draft.value.item))
const component = computed(() => requiredDrop(selected.value))
const dropItem = computed(() => ({ edition: selected.value.edition, id: component.value?.id ?? selected.value.id }))
const known = computed(() => preset(selected.value))
const sourceKey = new URLSearchParams(location.search).get('source')
const choices = ref<Source[]>(remembered?.saved.choices ?? sourcesFor(selected.value))
const source = ref<Source | undefined>(remembered ? remembered.source
  : choices.value.find(row => row.key === sourceKey) ?? choices.value[0])
const selectedRows = computed(() => {
  const sources = matchSources(choices.value, kills.value.map(row => row.key), selected.value.edition)
  return sources?.map((row, i) => ({
    ...row, count: kills.value[i].runs, rate: kills.value[i].rate, custom: row.rate !== kills.value[i].rate,
  })) ?? []
})
const label = computed(() => {
  const row = source.value
  if (row?.rate === undefined || row.rate !== parseRate(draft.value.rate)) return 'Wowhead'
  if (row.pooled) return 'Combined estimate'
  return row.credit === 'AtlasLoot' ? 'AtlasLoot estimate' : 'Wowhead estimate'
})
const atlasUrl = 'https://github.com/Sukecz/AtlasLoot-Revival#drop-rates'
const estimateLink = computed(() => label.value === 'AtlasLoot estimate' ? atlasUrl : itemLink(dropItem.value))
// KEEP: a mixed route has no single source. Check each boss before labeling
// the result as a raid estimate. See the Gluth override in acquisition.mjs.
const override = computed(() => multi.value ? selectedRows.value.some(row => row.custom)
  : source.value?.rate !== parseRate(draft.value.rate))
const rateState = ref<'ready' | 'looking' | 'missing' | 'offline'>('ready')
const missing = computed(() => !draft.value.rate && rateState.value !== 'ready')
let lookup: AbortController | undefined
const loadingItem = ref(false)

if (shared && !known.value && shared.item !== 'custom') {
  loadingItem.value = true
  requestPage({ edition: selected.value.edition, term: selected.value.id, group: '', page: 0 }, async response => {
    const item = response?.items[0]
    if (item && draft.value.item === shared.item) {
      selected.value = item
      const restored = resolveSources(item, true)
      if (multi.value && !selectedRows.value.length) await restored
    }
    if (multi.value && !selectedRows.value.length) invalidSources.value = true
    loadingItem.value = false
  })
} else if (multi.value && !selectedRows.value.length) invalidSources.value = true

const live = ref(true)
try {
  live.value = localStorage.getItem('loot-odds-live') !== 'false'
} catch { /* A private browser may block preferences. */ }

watch(live, value => {
  try {
    localStorage.setItem('loot-odds-live', String(value))
  } catch { /* Calculations still work in memory. */ }
})
watch([current, live], ([plan, automatic]) => {
  if (automatic && plan) applied.value = plan
})
const pending = computed(() => !current.value || !sameSchedule(current.value, applied.value))
const odds = computed(() => forecast(applied.value))
const total = computed(() => totalAttempts(odds.value.attempts, odds.value.weeks))
// KEEP: update the numbers in place. Restarting a fade on every click dropped even
// unchanged milestones to 55% opacity. See verifyPressStability in tests/browser.mjs.
const milestones = computed(() => targets.map(target => {
  const plan = applied.value
  if ('kills' in plan) {
    const weeks = periodsToReach(odds.value.logMiss, target)
    return { target, runs: weeks * odds.value.attempts, weeks }
  }
  const runs = runsToReach(plan.rate, target)
  return { target, runs, weeks: Math.ceil(runs / odds.value.attempts) }
}))

const notice = ref('')
let noticeTimer: ReturnType<typeof setTimeout>
function notify(message: string) {
  clearTimeout(noticeTimer)
  notice.value = message
  noticeTimer = setTimeout(() => { notice.value = '' }, 3000)
}

const resetting = ref(false)
async function reset() {
  if (resetting.value) return
  lookup?.abort()
  clearTimeout(noticeTimer)
  notice.value = ''
  // KEEP: Chromium could restore the old plan on immediate reload. Commit the
  // resume change before showing defaults. See the reset/reload browser check.
  if (resumeName) {
    resetting.value = true
    try {
      await forgetLast(resumeName)
      resumeName = undefined
    } catch {
      notify('Reset for this visit only. The browser could not clear the starting plan.')
    } finally {
      resetting.value = false
    }
  }
  active.value = undefined
  loadingItem.value = false
  invalidSources.value = false
  kills.value = []
  selected.value = initialItem(defaultPlan.item)
  rateState.value = 'ready'
  choices.value = sourcesFor(selected.value)
  source.value = choices.value[0]
  draft.value = asDraft(defaultPlan)
  applied.value = defaultPlan
  if (location.search) history.replaceState(null, '', location.pathname)
}
function calculate() {
  if (current.value) applied.value = current.value
}

const dialog = ref<HTMLDialogElement>()
const modal = ref<'items' | 'guide' | 'share' | 'sources' | 'plans' | 'save' | 'weekly' | 'history' | 'obtain' | 'completed' | 'stats' | 'roster'>('guide')
const fromStats = ref(false)
const titles = { sources: 'Choose drop sources', items: 'Choose an item', guide: 'How it works',
  share: 'Share your plan', plans: 'My plans', completed: 'My plans', save: 'Save plan', weekly: 'Weekly checklist',
  history: 'Kill history', obtain: 'Mark as obtained', stats: 'Farming stats', roster: 'Character roster' }
const planBusy = ref(false)
// KEEP: blurring a character name starts a write before the close click.
// Queue that click instead of disabling it. See the one-click close in verifyWeekly.
type Destination = 'close' | 'back' | 'history' | 'obtain'
let afterEdit: Destination | undefined
function leave(destination: Destination) {
  if (modal.value === 'weekly') {
    if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur()
    if (planBusy.value) {
      afterEdit = destination
      return
    }
  }
  if (planBusy.value) return
  if (destination === 'back') show('plans')
  else if (destination === 'history') show('history')
  else if (destination === 'obtain' && tracking.value) obtain(tracking.value)
  else dialog.value?.close()
}
function checklistBusy(value: boolean, failed = false) {
  planBusy.value = value
  if (value || !afterEdit) return
  const destination = afterEdit
  afterEdit = undefined
  if (!failed) leave(destination)
}
const canSave = computed(() => !pending.value && !loadingItem.value && rateState.value !== 'looking')
const planSnapshot = shallowRef<Snapshot>()
const tracking = shallowRef<SavedPlan>()
const now = ref(Date.now())
let resetTimer: ReturnType<typeof setTimeout>
function checkWeek() {
  clearTimeout(resetTimer)
  now.value = Date.now()
  // There are three distinct reset instants each week. A suspended tab may
  // miss its timer, so check the clock again on return.
  const reset = Math.min(nextReset('us', now.value), nextReset('eu', now.value), nextReset('kr', now.value))
  resetTimer = setTimeout(checkWeek, reset - now.value)
}
checkWeek()
window.addEventListener('focus', checkWeek)
window.addEventListener('pageshow', checkWeek)
document.addEventListener('visibilitychange', checkWeek)
onBeforeUnmount(() => {
  clearTimeout(resetTimer)
  window.removeEventListener('focus', checkWeek)
  window.removeEventListener('pageshow', checkWeek)
  document.removeEventListener('visibilitychange', checkWeek)
})
const activeRecord = computed(() => {
  if (!active.value || active.value.obtained || !canSave.value
    || active.value.query !== scheduleParams(applied.value, source.value?.key).toString()) return null
  return decodePlan(active.value)
})
function viewHistory(plan: SavedPlan) {
  tracking.value = plan
  show('history')
}
let returnTo: typeof modal.value | undefined
function obtain(plan: SavedPlan) {
  returnTo = dialog.value?.open ? modal.value : undefined
  tracking.value = plan
  show('obtain')
}
function cancelDrop() {
  if (returnTo === 'weekly') show('weekly')
  else if (returnTo) show(tracking.value?.obtained ? 'completed' : 'plans')
  else dialog.value?.close()
}
function completed(plan: SavedPlan) {
  if (active.value?.name === plan.name) active.value = undefined
  if (resumeName === plan.name) resumeName = undefined
  tracking.value = plan
  show('completed')
}
function track(plan: SavedPlan) {
  tracking.value = plan
  show('weekly')
}
function tracked(plan: SavedPlan) {
  tracking.value = plan
  if (plan.obtained) return
  if (active.value?.name === plan.name && active.value.query === plan.query) active.value = plan
}
function usePlan(saved: SavedPlan, prefix: string) {
  active.value = saved
  resumeName = saved.name
  if (location.search) history.replaceState(null, '', location.pathname)
  dialog.value?.close()
  notify(prefix + ' “' + saved.name + '”')
}
function saveCurrent({ saved, schedule }: LoadedPlan) {
  if (schedule.characters !== applied.value.characters) {
    draft.value.characters = String(schedule.characters)
    applied.value = schedule
  }
  usePlan(saved, 'Saved')
}
function restorePlan({ saved, schedule, source: boss }: LoadedPlan) {
  lookup?.abort()
  selected.value = saved.item
  choices.value = saved.choices
  source.value = boss
  kills.value = 'kills' in schedule ? schedule.kills : []
  draft.value = editPlan(schedule)
  applied.value = schedule
  invalidSources.value = false
  rateState.value = 'ready'
  usePlan(saved, 'Opened')
}
function changedPlan(previous: SavedPlan, next?: SavedPlan) {
  // KEEP: renaming another tab's edit must not authorize overwriting it with
  // this tab's earlier values. See the two-tab check in verifyPlanSafety.
  if (previous.name === active.value?.name) {
    active.value = previous.query === active.value.query ? next : undefined
  }
  if (previous.name === resumeName) resumeName = next?.name
}
const linkInput = ref<HTMLInputElement>()
const shareLink = computed(() => {
  const params = scheduleParams(applied.value, source.value?.key)
  return location.origin + location.pathname + '?' + params
})
const copyStatus = ref('')
const pickerSession = ref(0)
async function show(view: typeof modal.value) {
  if (view === 'plans' || view === 'completed' || view === 'save') {
    planSnapshot.value = canSave.value ? {
      item: selected.value, choices: choices.value,
      query: scheduleParams(applied.value, source.value?.key).toString(),
    } : undefined
  }
  if (view === 'weekly' || view === 'plans' || view === 'history' || view === 'completed') checkWeek()
  pickerSession.value++
  fromStats.value = view === 'history' && modal.value === 'stats' && !!dialog.value?.open
  modal.value = view
  copyStatus.value = ''
  await nextTick()
  if (!dialog.value?.open) dialog.value?.showModal()
  else {
    dialog.value.querySelector('.dialog-body')?.scrollTo(0, 0)
    dialog.value.querySelector<HTMLButtonElement>('.close')?.focus({ preventScroll: true })
  }
}
async function copy() {
  try {
    await navigator.clipboard.writeText(shareLink.value)
    copyStatus.value = 'Link copied'
  } catch {
    linkInput.value?.select()
    copyStatus.value = 'Copy the selected link to share your plan.'
  }
}
function editedRate() {
  lookup?.abort()
  rateState.value = 'ready'
}

function applySource(row?: Source) {
  source.value = row
  draft.value.rate = row?.rate === undefined ? '' : String(row.rate)
  rateState.value = row?.rate === undefined ? 'missing' : 'ready'
}

function chooseSource(row: Source, rate: string, characterCount: string, runs?: string) {
  lookup?.abort()
  draft.value.characters = characterCount
  kills.value = []
  invalidSources.value = false
  applySource(row)
  draft.value.rate = rate
  if (runs !== undefined) draft.value.runs = runs
  if (parseRate(rate) !== null) rateState.value = 'ready'
  dialog.value?.close()
}

function chooseMultiple(entries: Kill[], characterCount: string) {
  if (!matchSources(choices.value, entries.map(row => row.key), selected.value.edition)) return
  lookup?.abort()
  source.value = undefined
  invalidSources.value = false
  rateState.value = 'ready'
  draft.value.characters = characterCount
  kills.value = entries
  dialog.value?.close()
}

function select(item: Item) {
  lookup?.abort()
  if (itemKey(item) !== draft.value.item) active.value = undefined
  if (multi.value) draft.value.runs = '1'
  kills.value = []
  invalidSources.value = false
  selected.value = item
  draft.value.item = itemKey(item)
  dialog.value?.close()
  if (item.id === 'custom') {
    choices.value = []
    applySource()
    rateState.value = 'ready'
    document.querySelector<HTMLInputElement>('#rate')?.focus()
    return
  }
  resolveSources(item, false)
}

async function resolveSources(item: Item, restoring: boolean) {
  function update(tooltip?: string | null) {
    choices.value = sourcesFor(item, tooltip)
    const preferred = choices.value.find(row => row.rate !== undefined) ?? choices.value[0]
    if (restoring && multi.value) {
      source.value = undefined
    } else if (restoring) {
      // A shared rate may be a deliberate override. Keep it even if the estimate changed.
      source.value = sourceKey ? choices.value.find(row => row.key === sourceKey)
        : choices.value.length === 1 ? preferred : undefined
    } else applySource(preferred)
  }
  update()
  if (restoring && multi.value && selectedRows.value.length) return
  if (choices.value.some(row => row.rate !== undefined) || item.edition === 'titan' || historicalRate(item)) return
  // KEEP: an old tooltip must never overwrite a new selection or typed rate. See browser tests.
  const controller = new AbortController()
  lookup = controller
  // KEEP: a shared rate can arrive before its boss. Saving early lost the
  // source on reload. See the delayed tooltip check in verifyPlanSafety.
  rateState.value = 'looking'
  try {
    const html = await lookupTooltip(dropItem.value, AbortSignal.any([controller.signal, AbortSignal.timeout(6000)]))
    if (controller.signal.aborted) return
    update(html)
    if (restoring) rateState.value = 'ready'
  } catch {
    if (!controller.signal.aborted) rateState.value = restoring ? 'ready' : 'offline'
  }
}
</script>

<template>
  <header class="masthead">
    <img src="/art/logo.webp" alt="World of Warcraft" draggable="false" width="256" height="112">
  </header>
  <main class="wrap frame" :class="{ restoring: loadingItem }">
    <div class="title">
      <span class="portrait" aria-hidden="true"></span>
      <h1>Drop Chance Calculator</h1>
      <button class="game-button guide-button" @click="show('guide')" aria-label="How it works">
        <span>How it works</span><b aria-hidden="true">?</b>
      </button>
    </div>
    <div class="calculator grid">
      <form class="settings" :inert="resetting" @submit.prevent="calculate">
        <div>
          <div class="field-label flex items-center justify-between">
            <label id="target" for="choose">Target item</label>
            <span class="edition">{{ editions[selected.edition] }}</span>
          </div>
          <button id="choose" type="button" :disabled="loadingItem" class="inset item flex items-center w-full text-left" aria-haspopup="dialog"
            aria-labelledby="target selected" @click="show('items')">
            <img class="item-icon" :src="imageUrl(selected)" width="52" height="52" alt="" referrerpolicy="no-referrer"
              @error="fallbackIcon">
            <span class="min-w-0 flex-1" id="selected">
              <strong class="block" :class="'quality-' + selected.quality">{{ selected.name }}</strong>
              <span class="muted block">{{ selected.id === 'custom' ? 'Enter your own rate' : (groups[selected.group] ?? 'Item') + ' #' + selected.id }}</span>
            </span>
            <span class="search-icon" aria-hidden="true"></span>
          </button>
        </div>
        <div v-if="selected.id !== 'custom'" class="origin">
          <div class="field-label flex items-center justify-between">
            <span>{{ component ? 'Required drop' : multi ? 'Drop sources' : 'Drop source' }}</span>
            <button type="button" class="choose-source" aria-haspopup="dialog" aria-label="Choose drop sources" :disabled="rateState === 'looking'"
              v-if="choices.length > 1 || (choices.length && !source)" @click="show('sources')">
              {{ multi ? 'Edit (' + kills.length + ')' : 'Choose (' + choices.length + ')' }}<BaseIcon name="down" />
            </button>
          </div>
          <div v-if="component" class="component-drop">
            <a class="inline-flex items-center gap-1" :href="itemLink(dropItem)" target="_blank" rel="noopener noreferrer">
              {{ component.name }}<BaseIcon name="external" />
            </a>
            <p>{{ component.instruction }}</p>
          </div>
          <div v-if="multi && selectedRows.length" class="selected-sources">
            <div v-for="row in selectedRows" :key="row.key">
              <div class="encounter"><strong>{{ row.boss }}</strong><span>{{ sourceLabel(row) }}</span></div>
              <span class="source-values">{{ row.rate }}%<small>{{ characters ? units(row.count * characters, 'kill') + '/week' : '—' }}</small></span>
            </div>
          </div>
          <div v-else-if="source" :key="source.key" class="encounter">
            <strong>{{ source.boss }}</strong>
            <span>{{ sourceLabel(source) }}</span>
          </div>
          <span v-else class="muted">{{ loadingItem || rateState === 'looking' ? 'Checking sources'
            : choices.length ? 'Choose the encounter for this plan.' : 'No boss source listed.' }}</span>
        </div>
        <div v-if="!multi">
          <div class="field-label flex flex-wrap items-center justify-between gap-1">
            <label for="rate">{{ component ? 'Rate per kill' : 'Drop rate per run' }}</label>
            <a v-if="selected.id !== 'custom' && estimateLink" class="source inline-flex items-center" :href="estimateLink"
              target="_blank" rel="noopener noreferrer">
              {{ label }}<BaseIcon name="external" />
            </a>
          </div>
          <div class="inset rate flex items-center">
            <input id="rate" inputmode="decimal" autocomplete="off" v-model="draft.rate" @input="editedRate" :placeholder="rateState === 'looking' ? 'Checking Wowhead' : 'Enter a rate'"
              :aria-invalid="!missing && parseRate(draft.rate) === null" aria-describedby="rate-error">
            <span>%</span>
          </div>
          <button v-if="override && source?.rate !== undefined" type="button" class="restore-rate" @click="applySource(source)">Use {{ source.rate }}% estimate</button>
          <p v-if="missing && historicalRate(selected)" class="notice" role="status">Blizzard reduced this rate after Wrath. Enter a current estimate.</p>
          <p v-else-if="missing" class="notice" role="status">{{ rateState === 'looking' ? 'Looking up this item.' : rateState === 'offline' ? 'Lookup unavailable. Try again or use a personal rate.' : 'No rate listed for this source and game version.' }}</p>
          <p id="rate-error" v-show="!missing && parseRate(draft.rate) === null" class="error" role="alert">Use 0 to 100, with up to 6 decimal places.</p>
        </div>
        <div class="farm-counts">
          <QuantityField id="characters" label="Characters per week" v-model="draft.characters" />
          <div v-if="multi" class="quantity kill-count">
            <span class="field-label">Kills per week</span>
            <button type="button" class="inset stepper grid w-full" aria-label="Edit weekly kills" aria-haspopup="dialog"
              @click="show('sources')">
              <span>{{ weeklyKills?.toLocaleString('en-US') ?? '—' }}</span>
              <BaseIcon name="down" />
            </button>
          </div>
          <QuantityField v-else id="runs" label="Runs per character" v-model="draft.runs">
            <button type="button" class="info" aria-label="Which runs count?" @click="show('guide')">
              <BaseIcon name="info" />
            </button>
          </QuantityField>
          <QuantityField id="weeks" label="Weeks to farm" v-model="draft.weeks" />
        </div>
        <div v-if="active && activeRecord" class="farm-links">
          <div class="weekly-shortcut">
            <button type="button" class="track-plan" aria-haspopup="dialog" @click="track(active)">
              <WeeklyProgress :summary="weeklyTotal(activeRecord, now)" /><BaseIcon name="right" />
            </button>
          </div>
          <HistoryLink :plan="activeRecord" @open="viewHistory" />
          <button type="button" class="track-plan obtain-link" aria-haspopup="dialog" @click="obtain(active)">
            <BaseIcon name="trophy" />Mark as obtained
          </button>
        </div>
        <div class="actions">
          <div class="plan-bar flex items-center justify-between">
            <label class="toggle flex items-center">
              <input type="checkbox" v-model="live" role="switch">
              <span>Live updates</span>
            </label>
            <button type="button" class="my-plans inline-flex items-center gap-1" aria-haspopup="dialog" @click="show('plans')">
              <BaseIcon name="bookmark" />My plans
            </button>
          </div>
          <div class="action-row flex gap-2">
            <button type="button" class="game-button reset" @click="reset">Reset</button>
            <button type="button" class="game-button" :disabled="!canSave"
              aria-haspopup="dialog" @click="show('save')">Save plan</button>
            <button v-if="pending" type="submit" class="game-button primary" :disabled="!current">Calculate odds</button>
            <button v-else type="button" class="game-button primary" @click="show('share')">Share plan</button>
          </div>
        </div>
      </form>

      <section class="results flex flex-col" aria-label="Drop probabilities">
        <!-- KEEP: the shared-plan test caught a second background fetch after the
             preload finished. Keep the decoded parchment in the document. -->
        <img class="parchment" src="./art/paper.webp" alt="">
        <div class="summary" :inert="pending">
          <div aria-live="polite" aria-atomic="true">
            <h2>{{ component ? 'Chance of a drop' : 'Chance of at least one drop' }}</h2>
            <p v-if="component" class="drop-name">{{ component.name }}</p>
            <div class="chance">
              {{ weeklyPercent(odds.logMiss, odds.weeks) }}
            </div>
            <p class="period"><b>{{ units(total, odds.multiple ? 'kill' : 'run') }}</b> over <b>{{ units(applied.weeks, 'week') }}</b></p>
            <p class="muted breakdown">
              <strong>{{ weeklyPercent(odds.logMiss, 1) }} per week</strong>
              <span>{{ weeklyPercent(odds.logMiss, odds.weeks, true) }} no drop in {{ units(odds.weeks, 'week') }}</span>
            </p>
            <p v-if="component" class="drop-allocation">{{ override ? 'Includes your custom rate.' : 'Raid drop chance. Loot allocation is separate.' }}</p>
          </div>
        </div>
        <div class="divider"></div>
        <FarmChart :plan="odds" :inert="pending" />
        <div class="milestones" :inert="pending" :class="{ large: milestones.some(m => m.runs >= 1000000 && Number.isFinite(m.runs)) }">
          <h2>Drop milestones</h2>
          <dl class="grid grid-cols-4">
            <div v-for="m in milestones" :key="m.target">
              <dt>{{ m.target }}%</dt>
              <dd v-if="Number.isFinite(m.runs)">{{ units(m.runs, odds.multiple ? 'kill' : 'run') }}<small>Week {{ m.weeks.toLocaleString('en-US') }}</small></dd>
              <dd v-else>Never</dd>
            </div>
          </dl>
        </div>
        <div v-if="pending" class="pending grid place-content-center text-center" role="status">
          <h2>{{ selected.name }}</h2>
          <p v-if="invalidSources">This link contains unavailable or conflicting sources. Choose your sources again or reset the plan.</p>
          <p v-else>{{ missing ? (rateState === 'looking' ? 'Looking up the drop rate.' : 'No verified rate available. Check the item source or use a personal rate.') : current ? 'Calculate to update your odds.' : 'Check your inputs to see your odds.' }}</p>
        </div>
      </section>
    </div>
  </main>

  <footer class="wrap text-center">
    <a href="https://github.com/oushima/wow-loot-odds">WoW Loot Odds on GitHub</a>
    <span>Fan-made calculator. World of Warcraft © Blizzard Entertainment.</span>
  </footer>

  <div role="status" class="plan-notice" v-if="notice">{{ notice }}</div>
  <dialog ref="dialog" class="frame" :class="{ library: modal === 'items', 'source-dialog': modal === 'sources' }" aria-labelledby="dialog-title"
    @cancel.prevent="leave('close')" @click.self="leave('close')">
    <div class="dialog-body">
      <div class="flex items-center justify-between gap-2">
        <h2 id="dialog-title">{{ modal === 'obtain' && tracking?.obtained ? 'Edit drop' : titles[modal] }}</h2>
        <button aria-label="Close dialog" class="close" :disabled="planBusy && modal !== 'weekly'" @click="leave('close')"></button>
      </div>
      <ItemPicker v-if="modal === 'items'" :key="pickerSession" :selected="selected" @choose="select" />
      <PlanBook v-else-if="modal === 'plans' || modal === 'completed' || modal === 'save'" :key="'plans-' + pickerSession"
        :completed="modal === 'completed'" @obtain="obtain" @stats="show('stats')" @roster="show('roster')"
        :saving="modal === 'save'" :active="active" :current="planSnapshot" :now="now" @busy="planBusy = $event" @track="track" @history="viewHistory"
        @loaded="restorePlan" @saved="saveCurrent" @changed="changedPlan" @resume="resumeName = $event"
        @cancel="dialog?.close()" />
      <CharacterRoster v-else-if="modal === 'roster'" :key="'roster-' + pickerSession" @busy="planBusy = $event" @cancel="show('plans')" />
      <WeeklyChecklist v-else-if="modal === 'weekly' && tracking" :key="'weekly-' + pickerSession"
        :saved="tracking" :now="now" @busy="checklistBusy" @changed="tracked" @back="leave('back')" @history="leave('history')" @obtain="leave('obtain')" />
      <!-- KEEP: cancel and reopen must reload the latest attempts after another
           tab logs a kill. See verifyFreshDrop in tests/obtained.mjs. -->
      <ObtainItem v-else-if="modal === 'obtain' && tracking" :key="'drop-' + pickerSession" :saved="tracking" @busy="planBusy = $event"
        @completed="completed" @cancel="cancelDrop" />
      <FarmingStats v-else-if="modal === 'stats'" :key="'stats-' + pickerSession" @history="viewHistory" @back="show('completed')" />
      <KillHistory v-else-if="modal === 'history' && tracking" :key="'history-' + pickerSession" :name="tracking.name" :now="now"
        :from-stats="fromStats" @changed="tracked" @checklist="show('weekly')"
        @back="show(fromStats ? 'stats' : tracking.obtained ? 'completed' : 'plans')" />
      <SourcePicker v-else-if="modal === 'sources'" :key="'sources-' + pickerSession" :choices="choices" :item="selected"
        :characters="draft.characters" :single="invalidSources ? undefined : source" :rate="draft.rate" :saved="invalidSources ? [] : kills"
        @cancel="dialog?.close()" @single="chooseSource" @multiple="chooseMultiple" />
      <div v-else-if="modal === 'guide'" class="guide">
        <h3>Which runs count?</h3>
        <p>Set the number of characters you farm on each week. Enter weekly runs for one character, counting only kills that can award you the item. Five characters with one eligible run each give five chances. Check the difficulty and your <a href="https://us.forums.blizzard.com/en/wow/t/raid-bonus-roll-update/2341990">loot lockouts</a>.</p>
        <p v-if="source"><b>{{ source.boss }}</b> in {{ sourceLabel(source) }}.</p>
        <p v-if="known">Each character gets one eligible kill {{ selected.id === '32768' ? 'per day' : 'per week' }}.</p>
        <h3>What is my remaining chance this week?</h3>
        <p>Tick off kills in a saved plan’s weekly checklist. The remaining chance covers at least one drop from the kills left before reset. Each character has a separate chance. The combined chance includes every character, even on other pages. Past misses leave the next kill’s rate unchanged. The chart still shows the full plan.</p>
        <h3>How lucky was I?</h3>
        <p>Open My plans, then Completed. Lucky means the item dropped in fewer attempts than the average for your saved plan. Unlucky means it took more. Both counts include the winning kill. A 1% chance averages 100 attempts, but there’s no guarantee by the 100th kill.</p>
        <p>For multiple bosses, the average assumes you repeat one character’s saved kills in order until the first drop. Tap the luck comparison in Kill history to see the rates and order. The percentage compares attempt counts. Cumulative chance uses the rates recorded for your actual kills.</p>
        <h3>How do I combine bosses?</h3>
        <p>Choose your sources and tick every boss you kill each week. Each boss starts at one kill per character per week. Changing the character count scales every boss. For example, two characters killing three bosses once each give six chances. If your characters follow different routes, set characters to one and enter the actual weekly totals for each boss. A single clear can include several bosses. Check <a href="https://www.wowhead.com/guide/legacy-raid-guide-loot-lockouts-raid-skips-lfr-access-legacy-loot-and-transmog-23879">shared raid lockouts</a> before counting more than one difficulty.</p>
        <p>For independent drops, multiply the chances of missing every selected kill and subtract the result from 100%. For example, 10% and 20% give a 28% chance in one week. Mixed-rate milestones use the first full week that reaches the target.</p>
        <h3>Which drop rate applies?</h3>
        <p>Choose the encounter and difficulty you plan to run. The calculator uses the selected source’s estimate when available. A combined estimate pools several difficulties. Selecting one of those difficulties clears the field if it has no separate estimate.</p>
        <p>Rates from Wowhead and <a :href="atlasUrl">AtlasLoot Revival</a> estimate how often loot appears. If other players roll for the item, use your chance of receiving it. <a href="https://github.com/oushima/wow-loot-odds/blob/main/reference/sources.md">Data sources and coverage</a></p>
        <h3>What does the percentage mean?</h3>
        <p>With a fixed chance per eligible run, every roll is independent. A 1% drop has a 63.40% chance across 100 runs. After 100 misses, the next run still has a 1% chance.</p>
        <p>For a rate expressed as a fraction, the chance of at least one drop is <b>1 − (1 − rate)<sup>runs</sup></b>. For one source, milestones show the first run and week that reach that chance.</p>
        <h3>When should I use a custom rate?</h3>
        <p>Rates fill automatically when a source has an estimate. For Sulfuras and Classic Era Tier 3 armor, the calculator tracks the required raid drop. Crafting and quest requirements still apply. The lookup sends only the drop’s item ID and game edition. Community estimates can vary by difficulty. Adjust the rate for loot competition if needed.</p>
        <p>Changing odds like <a href="https://us.forums.blizzard.com/en/wow/t/the-x-45-heartbreaker-chance-to-drop/2055599/78">first-attempt boosts</a>, bad luck protection and <a href="https://us.forums.blizzard.com/en/wow/t/bonus-roll-bug-fix/2296109/">changing loot pools</a> fall outside this model.</p>
      </div>
      <div v-else class="sharing">
        <p v-if="'kills' in applied">{{ selected.name }} from {{ applied.kills.length }} sources over {{ units(applied.weeks, 'week') }}.</p>
        <p v-else>{{ selected.name }} at {{ applied.rate }}% per run for {{ units(total, 'run') }}.</p>
        <p>{{ units(applied.characters, 'character') }} farming {{ units(odds.attempts, odds.multiple ? 'kill' : 'run') }} per week in total.</p>
        <p v-if="source">{{ source.boss }} in {{ sourceLabel(source) }}</p>
        <label for="share-url">Plan link</label>
        <input ref="linkInput" id="share-url" class="inset w-full" readonly :value="shareLink" @click="linkInput?.select()">
        <button class="game-button primary" @click="copy"><BaseIcon name="link" />Copy link</button>
        <p role="status" class="text-center">{{ copyStatus }}</p>
      </div>
    </div>
  </dialog>
</template>
