<script setup lang="ts" vapor>
import { computed, nextTick, ref, watch } from 'vue'
import BaseIcon from './BaseIcon.vue'
import ItemPicker from './ItemPicker.vue'
import { editions, fallbackIcon, groups, imageUrl, itemKey, itemLink, lookupRate, preset, type Edition, type Item } from './catalog'
import { requestPage } from './library'
import FarmChart from './FarmChart.vue'
import {
  asDraft, defaultPlan, fromLink, mounts, maxCount, parseCount, parsePlan, parseRate,
  percent, runsToReach, targets, units, type Plan,
} from './odds'

const shared = fromLink(location.search)
const draft = ref(asDraft(shared ?? defaultPlan))
const applied = ref<Plan>(shared ?? defaultPlan)
const current = computed(() => parsePlan(draft.value))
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
const suggested = ref<number | null>(known.value?.rate ?? null)
const rateState = ref<'ready' | 'looking' | 'missing' | 'offline'>('ready')
const missing = computed(() => !draft.value.rate && rateState.value !== 'ready')
let lookup: AbortController | undefined
const loadingItem = ref(false)

if (shared && !known.value && shared.item !== 'custom') {
  loadingItem.value = true
  requestPage({ edition: selected.value.edition, term: selected.value.id, group: '', page: 0 }, response => {
    loadingItem.value = false
    const item = response?.items[0]
    if (item && draft.value.item === shared.item) selected.value = item
  })
}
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
const pending = computed(() => {
  const plan = current.value
  const last = applied.value
  return !plan || plan.item !== last.item || plan.rate !== last.rate || plan.runs !== last.runs || plan.weeks !== last.weeks
})
const total = computed(() => applied.value.runs * applied.value.weeks)
const results = ref<HTMLElement>()
watch(applied, () => {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
  for (const element of results.value?.querySelectorAll('.chance, .curve, .milestones dd, tbody') ?? []) {
    element.getAnimations().forEach(animation => animation.cancel())
    element.animate([{ opacity: 0.55, transform: 'translateY(3px)' }, { opacity: 1, transform: 'none' }],
      { duration: 230, easing: 'ease-out' })
  }
}, { flush: 'post' })
const milestones = computed(() => targets.map(target => {
  const runs = runsToReach(applied.value.rate, target)
  return { target, runs, weeks: Math.ceil(runs / applied.value.runs) }
}))
const fields = [
  { key: 'runs', label: 'Runs per week' },
  { key: 'weeks', label: 'Weeks to farm' },
] as const

function reset() {
  lookup?.abort()
  loadingItem.value = false
  selected.value = initialItem(defaultPlan.item)
  rateState.value = 'ready'
  suggested.value = defaultPlan.rate
  draft.value = asDraft(defaultPlan)
  applied.value = defaultPlan
  if (shared) history.replaceState(null, '', location.pathname)
}
function step(key: 'runs' | 'weeks', amount: number) {
  const value = parseCount(draft.value[key]) ?? 0
  draft.value[key] = String(Math.max(1, Math.min(maxCount, value + amount)))
}
function calculate() {
  if (current.value) applied.value = current.value
}

const dialog = ref<HTMLDialogElement>()
const modal = ref<'items' | 'guide' | 'share'>('guide')
const titles = { items: 'Choose an item', guide: 'How it works', share: 'Share your plan' }
const linkInput = ref<HTMLInputElement>()
const shareLink = computed(() => location.origin + location.pathname + '?' + new URLSearchParams(asDraft(applied.value)))
const copyStatus = ref('')
const pickerSession = ref(0)
async function show(view: typeof modal.value) {
  if (view === 'items') pickerSession.value++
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

async function select(item: Item) {
  lookup?.abort()
  selected.value = item
  draft.value.item = itemKey(item)
  const rate = preset(item)?.rate
  suggested.value = rate ?? null
  draft.value.rate = rate ? String(rate) : ''
  rateState.value = 'ready'
  dialog.value?.close()
  if (item.id === 'custom') {
    document.querySelector<HTMLInputElement>('#rate')?.focus()
    return
  }
  if (rate) return

  // KEEP: an old tooltip must never overwrite a new selection or typed rate. See browser tests.
  const controller = new AbortController()
  lookup = controller
  rateState.value = 'looking'
  try {
    const value = await lookupRate(item, AbortSignal.any([controller.signal, AbortSignal.timeout(6000)]))
    if (controller.signal.aborted) return
    suggested.value = value
    rateState.value = value === null ? 'missing' : 'ready'
    if (value !== null) draft.value.rate = String(value)
  } catch {
    if (!controller.signal.aborted) rateState.value = 'offline'
  }
}
</script>

<template>
  <header class="masthead">
    <img src="/art/logo.webp" alt="World of Warcraft" width="256" height="112">
  </header>
  <main class="wrap frame">
    <div class="title">
      <span class="portrait" aria-hidden="true"></span>
      <h1>Drop Chance Calculator</h1>
      <button class="game-button guide-button" @click="show('guide')" aria-label="How it works">
        <span>How it works</span><b aria-hidden="true">?</b>
      </button>
    </div>
    <div class="calculator grid">
      <form class="settings flex flex-col" @submit.prevent="calculate">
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
              <span class="muted block">{{ known?.zone ?? (selected.id === 'custom' ? 'Enter your own rate' : (groups[selected.group] ?? 'Item') + ' #' + selected.id) }}</span>
            </span>
            <span class="search-icon" aria-hidden="true"></span>
          </button>
        </div>
        <div>
          <div class="field-label flex items-center justify-between">
            <label for="rate">Drop rate per run</label>
            <a v-if="selected.id !== 'custom' && itemLink(selected)" class="source inline-flex items-center" :href="itemLink(selected)"
              target="_blank" rel="noopener noreferrer">
              {{ suggested !== null && parseRate(draft.rate) === suggested ? 'Wowhead estimate' : 'Wowhead' }}<BaseIcon name="external" />
            </a>
          </div>
          <div class="inset rate flex items-center">
            <input id="rate" inputmode="decimal" autocomplete="off" v-model="draft.rate" @input="editedRate" :placeholder="rateState === 'looking' ? 'Checking Wowhead' : 'Enter a rate'"
              :aria-invalid="!missing && parseRate(draft.rate) === null" aria-describedby="rate-error">
            <span>%</span>
          </div>
          <p v-if="missing" class="notice" role="status">{{ rateState === 'looking' ? 'Looking up this item.' : rateState === 'offline' ? 'Lookup unavailable. Enter a rate.' : 'No rate listed. Enter your chance per eligible run.' }}</p>
          <p id="rate-error" v-show="!missing && parseRate(draft.rate) === null" class="error" role="alert">Use 0 to 100, with up to 6 decimal places.</p>
        </div>
        <div v-for="field in fields" :key="field.key">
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

      <section ref="results" class="results flex flex-col" aria-label="Drop probabilities">
        <div class="summary" :inert="pending">
          <div aria-live="polite" aria-atomic="true">
            <h2>Chance of at least one drop</h2>
            <div class="chance">
              {{ percent(applied.rate, total) }}
            </div>
            <p class="period"><b>{{ units(total, 'run') }}</b> over <b>{{ units(applied.weeks, 'week') }}</b></p>
            <p class="muted">{{ percent(applied.rate, total, true) }} chance of no drop</p>
          </div>
        </div>
        <div class="divider"></div>
        <FarmChart :plan="applied" :inert="pending" />
        <div class="milestones" :inert="pending" :class="{ large: milestones.some(m => m.runs >= 1000000 && Number.isFinite(m.runs)) }">
          <h2>Drop milestones</h2>
          <dl class="grid grid-cols-4">
            <div v-for="m in milestones" :key="m.target">
              <dt>{{ m.target }}%</dt>
              <dd v-if="Number.isFinite(m.runs)">{{ units(m.runs, 'run') }}<small>Week {{ m.weeks.toLocaleString('en-US') }}</small></dd>
              <dd v-else>Never</dd>
            </div>
          </dl>
        </div>
        <div v-if="pending" class="pending grid place-content-center text-center" role="status">
          <h2>{{ selected.name }}</h2>
          <p>{{ missing ? (rateState === 'looking' ? 'Looking up the drop rate.' : 'Enter a drop rate to calculate your odds.') : current ? 'Calculate to update your odds.' : 'Check your inputs to see your odds.' }}</p>
        </div>
      </section>
    </div>
  </main>

  <footer class="wrap text-center">
    <a href="https://github.com/oushima/wow-loot-odds">WoW Loot Odds on GitHub</a>
    <span>Fan-made calculator. World of Warcraft © Blizzard Entertainment.</span>
  </footer>

  <dialog ref="dialog" class="frame" :class="{ library: modal === 'items' }" aria-labelledby="dialog-title" @click.self="dialog?.close()">
    <div class="dialog-body">
      <div class="flex items-center justify-between gap-2">
        <h2 id="dialog-title">{{ titles[modal] }}</h2>
        <button aria-label="Close dialog" class="close" @click="dialog?.close()"></button>
      </div>
      <ItemPicker v-if="modal === 'items'" :key="pickerSession" :selected="selected" @choose="select" />
      <div v-else-if="modal === 'guide'" class="guide">
        <h3>Which runs count?</h3>
        <p>Count only kills that can award you the item. For a weekly raid, five runs can mean one kill each on five eligible characters. Check the difficulty and your <a href="https://us.forums.blizzard.com/en/wow/t/raid-bonus-roll-update/2341990">loot lockouts</a>.</p>
        <p v-if="known"><b>{{ selected.name }}</b> drops from {{ known.boss }} in {{ known.zone }}. Each character gets one eligible kill {{ selected.id === '32768' ? 'per day' : 'per week' }}.</p>
        <h3>What does the percentage mean?</h3>
        <p>With a fixed chance per eligible run, every roll is independent. A 1% drop has a 63.40% chance across 100 runs. After 100 misses, the next run still has a 1% chance.</p>
        <p>For a rate expressed as a fraction, the chance of at least one drop is <b>1 − (1 − rate)<sup>runs</sup></b>. Each milestone shows the first run and week that reach that chance.</p>
        <h3>When should I use a custom rate?</h3>
        <p>Item names come from game data. Some items are unavailable or come from vendors, quests or crafting. Wowhead percentages are community estimates and can vary by difficulty. Only the selected item ID and game edition are used for rate lookup. Use your personal chance of receiving the item. Adjust for group competition or an event with a known fixed bonus.</p>
        <p>Changing odds like <a href="https://us.forums.blizzard.com/en/wow/t/the-x-45-heartbreaker-chance-to-drop/2055599/78">first-attempt boosts</a>, bad luck protection and <a href="https://us.forums.blizzard.com/en/wow/t/bonus-roll-bug-fix/2296109/">changing loot pools</a> fall outside this model.</p>
      </div>
      <div v-else class="sharing">
        <p>{{ selected.name }} at {{ applied.rate }}% per run for {{ units(total, 'run') }}.</p>
        <label for="share-url">Plan link</label>
        <input ref="linkInput" id="share-url" class="inset w-full" readonly :value="shareLink" @click="linkInput?.select()">
        <button class="game-button primary" @click="copy"><BaseIcon name="link" />Copy link</button>
        <p role="status" class="text-center">{{ copyStatus }}</p>
      </div>
    </div>
  </dialog>
</template>
