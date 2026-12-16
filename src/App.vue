<script setup lang="ts" vapor>
import { computed, nextTick, ref, watch } from 'vue'
import BaseIcon from './BaseIcon.vue'
import ItemPicker from './ItemPicker.vue'
import { editions, fallbackIcon, groups, imageUrl, itemKey, itemLink, lookupTooltip, preset, type Edition, type Item } from './catalog'
import { historicalRate, matchSources, sourceLabel, sourcesFor, type Source } from './sources'
import { requestPage } from './library'
import FarmChart from './FarmChart.vue'
import SourcePicker from './SourcePicker.vue'
import {
  asDraft, defaultPlan, forecast, maxCount, mounts, parseCount, parsePlan, parseRate,
  periodsToReach, runsToReach, sameSchedule, scheduleFromLink, scheduleParams, targets,
  units, weeklyPercent, type Kill, type Schedule,
} from './odds'

const shared = scheduleFromLink(location.search)
const initial = shared ?? defaultPlan
const draft = ref('kills' in initial
  ? { item: initial.item, rate: '', runs: '1', weeks: String(initial.weeks) }
  : asDraft(initial))
const applied = ref<Schedule>(initial)
const kills = ref<Kill[]>('kills' in initial ? initial.kills : [])
const multi = computed(() => kills.value.length > 1)
const invalidSources = ref(new URLSearchParams(location.search).has('kill') && !shared)
const current = computed<Schedule | null>(() => {
  if (invalidSources.value) return null
  if (!multi.value) return parsePlan(draft.value)
  const weeks = parseCount(draft.value.weeks)
  return weeks ? { item: draft.value.item, weeks, kills: kills.value } : null
})
function initialItem(key: string): Item {
  const builtIn = mounts.find(m => m.id === key)
  const [version, id] = key.includes(':') ? key.split(':') : ['retail', key]
  return {
    id, name: builtIn?.name ?? (key === 'custom' ? 'Custom item' : 'Item #' + id),
    quality: builtIn ? 4 : 1, group: builtIn ? 'mount' : '', icon: '', edition: version as Edition,
  }
}
const selected = ref(initialItem(draft.value.item))
const known = computed(() => preset(selected.value))
const sourceKey = new URLSearchParams(location.search).get('source')
const choices = ref<Source[]>(sourcesFor(selected.value))
const source = ref<Source | undefined>(choices.value.find(row => row.key === sourceKey) ?? choices.value[0])
const selectedRows = computed(() => {
  const sources = matchSources(choices.value, kills.value.map(row => row.key), selected.value.edition)
  return sources?.map((row, i) => ({ ...row, count: kills.value[i].runs, rate: kills.value[i].rate })) ?? []
})
const label = computed(() => {
  const row = source.value
  if (row?.rate === undefined || row.rate !== parseRate(draft.value.rate)) return 'Wowhead'
  if (row.pooled) return 'Combined estimate'
  return row.credit === 'AtlasLoot' ? 'AtlasLoot estimate' : 'Wowhead estimate'
})
const atlasUrl = 'https://github.com/Sukecz/AtlasLoot-Revival#drop-rates'
const estimateLink = computed(() => label.value === 'AtlasLoot estimate' ? atlasUrl : itemLink(selected.value))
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
const total = computed(() => odds.value.attempts * odds.value.weeks)
// KEEP: update the numbers in place. Restarting a fade on every click dropped even
// unchanged milestones to 55% opacity. See verifyPressStability in tests/browser.mjs.
const milestones = computed(() => targets.map(target => {
  const plan = applied.value
  if ('kills' in plan) {
    const weeks = periodsToReach(odds.value.logMiss, target)
    return { target, runs: weeks * odds.value.attempts, weeks }
  }
  const runs = runsToReach(plan.rate, target)
  return { target, runs, weeks: Math.ceil(runs / plan.runs) }
}))
const fields = [
  { key: 'runs', label: 'Runs per week' },
  { key: 'weeks', label: 'Weeks to farm' },
] as const

function reset() {
  lookup?.abort()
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
function step(key: 'runs' | 'weeks', amount: number) {
  const value = parseCount(draft.value[key]) ?? 0
  draft.value[key] = String(Math.max(1, Math.min(maxCount, value + amount)))
}
function calculate() {
  if (current.value) applied.value = current.value
}

const dialog = ref<HTMLDialogElement>()
const modal = ref<'items' | 'guide' | 'share' | 'sources'>('guide')
const titles = { sources: 'Choose drop sources', items: 'Choose an item', guide: 'How it works', share: 'Share your plan' }
const linkInput = ref<HTMLInputElement>()
const shareLink = computed(() => {
  const params = scheduleParams(applied.value, source.value?.key)
  return location.origin + location.pathname + '?' + params
})
const copyStatus = ref('')
const pickerSession = ref(0)
async function show(view: typeof modal.value) {
  if (view === 'items' || view === 'sources') pickerSession.value++
  modal.value = view
  copyStatus.value = ''
  await nextTick()
  dialog.value?.showModal()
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

function chooseSource(row: Source, rate: string, runs?: string) {
  lookup?.abort()
  kills.value = []
  invalidSources.value = false
  applySource(row)
  draft.value.rate = rate
  if (runs !== undefined) draft.value.runs = runs
  if (parseRate(rate) !== null) rateState.value = 'ready'
  dialog.value?.close()
}

function chooseMultiple(entries: Kill[]) {
  if (!matchSources(choices.value, entries.map(row => row.key), selected.value.edition)) return
  lookup?.abort()
  source.value = undefined
  invalidSources.value = false
  rateState.value = 'ready'
  kills.value = entries
  dialog.value?.close()
}

function select(item: Item) {
  lookup?.abort()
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
  if (!restoring) rateState.value = 'looking'
  try {
    const html = await lookupTooltip(item, AbortSignal.any([controller.signal, AbortSignal.timeout(6000)]))
    if (!controller.signal.aborted) update(html)
  } catch {
    if (!controller.signal.aborted && !restoring) rateState.value = 'offline'
  }
}
</script>

<template>
  <header class="masthead">
    <img src="/art/logo.webp" alt="World of Warcraft" width="256" height="112">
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
      <form class="settings" @submit.prevent="calculate">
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
            <span>{{ multi ? 'Drop sources' : 'Drop source' }}</span>
            <button type="button" class="choose-source" aria-haspopup="dialog" aria-label="Choose drop sources" :disabled="rateState === 'looking'"
              v-if="choices.length > 1 || (choices.length && !source)" @click="show('sources')">
              {{ multi ? 'Edit (' + kills.length + ')' : 'Choose (' + choices.length + ')' }}<BaseIcon name="down" />
            </button>
          </div>
          <div v-if="multi && selectedRows.length" class="selected-sources">
            <div v-for="row in selectedRows" :key="row.key">
              <div class="encounter"><strong>{{ row.boss }}</strong><span>{{ sourceLabel(row) }}</span></div>
              <span class="source-values">{{ row.rate }}%<small>{{ units(row.count, 'kill') }}/week</small></span>
            </div>
          </div>
          <div v-else-if="source" :key="source.key" class="encounter">
            <strong>{{ source.boss }}</strong>
            <span>{{ sourceLabel(source) }}</span>
          </div>
          <span v-else class="muted">{{ loadingItem || rateState === 'looking' ? 'Checking sources'
            : choices.length ? 'Choose the encounter for this plan.' : 'No boss source listed.' }}</span>
        </div>
        <div v-if="multi" class="quantity kill-count">
          <span class="field-label">Kills per week</span>
          <button type="button" class="inset w-full" aria-label="Edit weekly kills" aria-haspopup="dialog"
            @click="show('sources')">{{ kills.reduce((sum, row) => sum + row.runs, 0).toLocaleString('en-US') }}</button>
        </div>
        <div v-else>
          <div class="field-label flex items-center justify-between">
            <label for="rate">Drop rate per run</label>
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
          <p v-if="missing && historicalRate(selected)" class="notice" role="status">Blizzard reduced this rate after Wrath. Enter a current estimate.</p>
          <p v-else-if="missing" class="notice" role="status">{{ rateState === 'looking' ? 'Looking up this item.' : rateState === 'offline' ? 'Lookup unavailable. Enter a rate.' : 'No rate listed. Enter your chance per eligible run.' }}</p>
          <p id="rate-error" v-show="!missing && parseRate(draft.rate) === null" class="error" role="alert">Use 0 to 100, with up to 6 decimal places.</p>
        </div>
        <div v-for="field in fields" :key="field.key" v-show="!multi || field.key !== 'runs'" class="quantity">
          <div class="field-label flex items-center gap-2">
            <label :for="field.key">{{ field.label }}</label>
            <button type="button" v-if="field.key === 'runs'" class="info" aria-label="Which runs count?" @click="show('guide')">
              <BaseIcon name="info" />
            </button>
          </div>
          <div class="inset stepper grid">
            <button type="button" :aria-label="'Decrease ' + field.label.toLowerCase()"
              :disabled="parseCount(draft[field.key]) === 1" @click="step(field.key, -1)" class="minus"></button>
            <input :id="field.key" inputmode="numeric" autocomplete="off" :value="draft[field.key]"
              @input="draft[field.key] = ($event.target as HTMLInputElement).value"
              @keydown.up.prevent="step(field.key, 1)" @keydown.down.prevent="step(field.key, -1)"
              :aria-invalid="!parseCount(draft[field.key])" :aria-describedby="field.key + '-error'">
            <button type="button" :aria-label="'Increase ' + field.label.toLowerCase()"
              :disabled="parseCount(draft[field.key]) === maxCount" @click="step(field.key, 1)" class="plus"></button>
          </div>
          <p :id="field.key + '-error'" v-show="!parseCount(draft[field.key])" class="error" role="alert">Enter a whole number from 1 to 99,999.</p>
        </div>
        <div class="actions">
          <label class="toggle flex items-center">
            <input type="checkbox" v-model="live" role="switch">
            <span>Live updates</span>
          </label>
          <div class="action-row flex gap-2">
            <button type="button" class="game-button reset" @click="reset">Reset</button>
            <button v-if="pending" type="submit" class="game-button primary" :disabled="!current">Calculate odds</button>
            <button v-else type="button" class="game-button primary" @click="show('share')">Share plan</button>
          </div>
        </div>
      </form>

      <section class="results flex flex-col" aria-label="Drop probabilities">
        <div class="summary" :inert="pending">
          <div aria-live="polite" aria-atomic="true">
            <h2>Chance of at least one drop</h2>
            <div class="chance">
              {{ weeklyPercent(odds.logMiss, odds.weeks) }}
            </div>
            <p class="period"><b>{{ units(total, odds.multiple ? 'kill' : 'run') }}</b> over <b>{{ units(applied.weeks, 'week') }}</b></p>
            <p v-if="odds.multiple" class="muted breakdown">
              <strong>{{ weeklyPercent(odds.logMiss, 1) }} per week</strong>
              <span>{{ weeklyPercent(odds.logMiss, odds.weeks, true) }} no drop in {{ units(odds.weeks, 'week') }}</span>
            </p>
            <p v-else class="muted">{{ weeklyPercent(odds.logMiss, odds.weeks, true) }} chance of no drop</p>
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
          <p v-else>{{ missing ? (rateState === 'looking' ? 'Looking up the drop rate.' : 'Enter a drop rate to calculate your odds.') : current ? 'Calculate to update your odds.' : 'Check your inputs to see your odds.' }}</p>
        </div>
      </section>
    </div>
  </main>

  <footer class="wrap text-center">
    <a href="https://github.com/oushima/wow-loot-odds">WoW Loot Odds on GitHub</a>
    <span>Fan-made calculator. World of Warcraft © Blizzard Entertainment.</span>
  </footer>

  <dialog ref="dialog" class="frame" :class="{ library: modal === 'items', 'source-dialog': modal === 'sources' }" aria-labelledby="dialog-title" @click.self="dialog?.close()">
    <div class="dialog-body">
      <div class="flex items-center justify-between gap-2">
        <h2 id="dialog-title">{{ titles[modal] }}</h2>
        <button aria-label="Close dialog" class="close" @click="dialog?.close()"></button>
      </div>
      <ItemPicker v-if="modal === 'items'" :key="pickerSession" :selected="selected" @choose="select" />
      <SourcePicker v-else-if="modal === 'sources'" :key="'sources-' + pickerSession" :choices="choices" :item="selected"
        :single="invalidSources ? undefined : source" :rate="draft.rate" :saved="invalidSources ? [] : kills"
        @cancel="dialog?.close()" @single="chooseSource" @multiple="chooseMultiple" />
      <div v-else-if="modal === 'guide'" class="guide">
        <h3>Which runs count?</h3>
        <p>Count only kills that can award you the item. For a weekly raid, five runs can mean one kill each on five eligible characters. Check the difficulty and your <a href="https://us.forums.blizzard.com/en/wow/t/raid-bonus-roll-update/2341990">loot lockouts</a>.</p>
        <p v-if="source"><b>{{ source.boss }}</b> in {{ sourceLabel(source) }}.</p>
        <p v-if="known">Each character gets one eligible kill {{ selected.id === '32768' ? 'per day' : 'per week' }}.</p>
        <h3>How do I combine bosses?</h3>
        <p>Choose your sources and tick every boss you kill each week. Each starts at one eligible kill per week. Adjust the rates and counts for your characters, then press Apply. A single clear can include several bosses. Check <a href="https://www.wowhead.com/guide/legacy-raid-guide-loot-lockouts-raid-skips-lfr-access-legacy-loot-and-transmog-23879">shared raid lockouts</a> before counting more than one difficulty.</p>
        <p>For independent drops, multiply the chances of missing every selected kill and subtract the result from 100%. For example, 10% and 20% give a 28% chance in one week. Mixed-rate milestones use the first full week that reaches the target.</p>
        <h3>Which drop rate applies?</h3>
        <p>Choose the encounter and difficulty you plan to run. The calculator uses the selected source’s estimate when available. A combined estimate pools several difficulties. Selecting one of those difficulties clears the field if it has no separate estimate.</p>
        <p>Rates from Wowhead and <a :href="atlasUrl">AtlasLoot Revival</a> estimate how often loot appears. If other players roll for the item, use your chance of receiving it. <a href="https://github.com/oushima/wow-loot-odds/blob/main/reference/sources.md">Data sources and coverage</a></p>
        <h3>What does the percentage mean?</h3>
        <p>With a fixed chance per eligible run, every roll is independent. A 1% drop has a 63.40% chance across 100 runs. After 100 misses, the next run still has a 1% chance.</p>
        <p>For a rate expressed as a fraction, the chance of at least one drop is <b>1 − (1 − rate)<sup>runs</sup></b>. For one source, milestones show the first run and week that reach that chance.</p>
        <h3>When should I use a custom rate?</h3>
        <p>Item names come from game data. Some items are unavailable or come from vendors, quests or crafting. Wowhead percentages are community estimates and can vary by difficulty. Only the selected item ID and game edition are used for rate lookup. Use your personal chance of receiving the item. Adjust for group competition or an event with a known fixed bonus.</p>
        <p>Changing odds like <a href="https://us.forums.blizzard.com/en/wow/t/the-x-45-heartbreaker-chance-to-drop/2055599/78">first-attempt boosts</a>, bad luck protection and <a href="https://us.forums.blizzard.com/en/wow/t/bonus-roll-bug-fix/2296109/">changing loot pools</a> fall outside this model.</p>
      </div>
      <div v-else class="sharing">
        <p v-if="'kills' in applied">{{ selected.name }} from {{ applied.kills.length }} sources over {{ units(applied.weeks, 'week') }}.</p>
        <p v-else>{{ selected.name }} at {{ applied.rate }}% per run for {{ units(total, 'run') }}.</p>
        <p v-if="source">{{ source.boss }} in {{ sourceLabel(source) }}</p>
        <label for="share-url">Plan link</label>
        <input ref="linkInput" id="share-url" class="inset w-full" readonly :value="shareLink" @click="linkInput?.select()">
        <button class="game-button primary" @click="copy"><BaseIcon name="link" />Copy link</button>
        <p role="status" class="text-center">{{ copyStatus }}</p>
      </div>
    </div>
  </dialog>
</template>
