<script setup lang="ts" vapor>
import { computed, nextTick, ref, watch } from 'vue'
import BaseIcon from './BaseIcon.vue'
import FarmChart from './FarmChart.vue'
import {
  asDraft, custom, defaultPlan, fromLink, items, maxCount, parseCount, parsePlan, parseRate,
  percent, runsToReach, targets, units, type Plan,
} from './odds'

const shared = fromLink(location.search)
const draft = ref(asDraft(shared ?? defaultPlan))
const applied = ref<Plan>(shared ?? defaultPlan)
const current = computed(() => parsePlan(draft.value))
const selected = computed(() => items.find(entry => entry.id === draft.value.item) ?? custom)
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
async function show(view: typeof modal.value) {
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
function select(item: typeof custom) {
  draft.value.item = item.id
  draft.value.rate = String(item.rate)
  dialog.value?.close()
  if (item === custom) document.querySelector<HTMLInputElement>('#rate')?.select()
}
</script>

<template>
  <header class="masthead">
    <div class="wrap flex items-center justify-between">
      <div class="brand flex items-center gap-3">
        <img src="/wow.png" width="36" height="36" alt="World of Warcraft">
        <span class="gilded">Loot Odds</span>
      </div>
      <nav class="flex items-center" aria-label="Resources">
        <button class="inline-flex items-center gap-2" @click="show('guide')">
          <BaseIcon name="book" />How it works
        </button>
        <a class="inline-flex items-center gap-2" href="https://github.com/oushima/wow-loot-odds" aria-label="GitHub">
          <span class="github" aria-hidden="true"></span><span class="github-label">GitHub</span>
        </a>
      </nav>
    </div>
  </header>

  <main class="wrap">
    <div class="title flex items-center justify-center">
      <span class="flourish"></span>
      <h1 class="gilded text-center">Drop Chance Calculator</h1>
      <span class="flourish"></span>
    </div>
    <div class="calculator grid">
      <form class="frame settings flex flex-col" @submit.prevent="calculate">
        <div class="heading flex items-center gap-3">
          <BaseIcon name="swords" /><h2>Farm settings</h2><span class="rule"></span>
        </div>
        <div>
          <div class="field-label" id="target">Target item</div>
          <button type="button" class="inset item flex items-center w-full text-left" aria-haspopup="dialog"
            aria-labelledby="target selected" @click="show('items')">
            <img class="item-icon" :src="'./icons/' + selected.id + '.jpg'" alt="" width="44" height="44">
            <span class="min-w-0 flex-1" id="selected">
              <strong class="block" :class="{ epic: selected !== custom }">{{ selected.name }}</strong>
              <span class="muted block">{{ selected.zone }}</span>
            </span>
            <BaseIcon name="down" />
          </button>
        </div>
        <div>
          <div class="field-label flex items-center justify-between">
            <label for="rate">Drop rate per run</label>
            <a v-if="selected !== custom" class="source inline-flex items-center" :href="'https://www.wowhead.com/item=' + selected.id"
              target="_blank" rel="noopener noreferrer">
              {{ current?.rate === selected.rate ? 'Wowhead estimate' : 'View on Wowhead' }}<BaseIcon name="external" />
            </a>
          </div>
          <div class="inset rate flex items-center">
            <input id="rate" inputmode="decimal" autocomplete="off" v-model="draft.rate"
              :aria-invalid="parseRate(draft.rate) === null" aria-describedby="rate-error">
            <span>%</span>
          </div>
          <p id="rate-error" v-show="parseRate(draft.rate) === null" class="error" role="alert">Use 0 to 100, with up to 6 decimal places.</p>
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
              :disabled="parseCount(draft[field.key]) === 1" @click="step(field.key, -1)">−</button>
            <input :id="field.key" inputmode="numeric" autocomplete="off" :value="draft[field.key]"
              @input="draft[field.key] = ($event.target as HTMLInputElement).value"
              @keydown.up.prevent="step(field.key, 1)" @keydown.down.prevent="step(field.key, -1)"
              :aria-invalid="!parseCount(draft[field.key])" :aria-describedby="field.key + '-error'">
            <button type="button" :aria-label="'Increase ' + field.label.toLowerCase()"
              :disabled="parseCount(draft[field.key]) === maxCount" @click="step(field.key, 1)">+</button>
          </div>
          <p :id="field.key + '-error'" v-show="!parseCount(draft[field.key])" class="error" role="alert">Enter a whole number from 1 to 99,999.</p>
        </div>
        <div class="actions">
          <button v-if="pending" type="submit" class="primary" :disabled="!current">
            <BaseIcon name="dice" />Calculate odds
          </button>
          <button v-else type="button" class="primary" @click="show('share')">
            <BaseIcon name="link" />Share plan
          </button>
          <div class="flex items-center justify-between">
            <label class="toggle flex items-center gap-2">
              <input type="checkbox" v-model="live" role="switch">
              <span>Live updates</span>
            </label>
            <button type="button" class="reset flex items-center gap-1.5" @click="reset"><BaseIcon name="reset" />Reset</button>
          </div>
        </div>
      </form>

      <section ref="results" class="frame results flex flex-col" aria-label="Drop probabilities">
        <div class="summary relative" :inert="pending">
          <div class="magic" aria-hidden="true"></div>
          <div class="relative" aria-live="polite" aria-atomic="true">
            <h2>Chance of at least one drop</h2>
            <div class="chance gilded" :class="{ bound: percent(applied.rate, total).length > 6 }" :key="percent(applied.rate, total)">
              {{ percent(applied.rate, total) }}
            </div>
            <p class="period" :class="{ wide: total >= 10000 }"><b>{{ units(total, 'run') }}</b> over <b>{{ units(applied.weeks, 'week') }}</b></p>
            <p class="muted">{{ percent(applied.rate, total, true) }} chance of no drop</p>
          </div>
        </div>
        <div class="divider"><span></span></div>
        <FarmChart :plan="applied" :inert="pending" />
        <div class="milestones" :inert="pending" :class="{ large: milestones.some(m => m.runs >= 1000000 && Number.isFinite(m.runs)) }">
          <div class="heading flex items-center gap-3"><h2>Drop milestones</h2><span class="rule"></span></div>
          <dl class="grid grid-cols-4">
            <div v-for="m in milestones" :key="m.target">
              <dt>{{ m.target }}%</dt>
              <dd v-if="Number.isFinite(m.runs)">{{ units(m.runs, 'run') }}<small>Week {{ m.weeks.toLocaleString('en-US') }}</small></dd>
              <dd v-else>Never</dd>
            </div>
          </dl>
        </div>
        <div v-if="pending" class="pending grid place-content-center text-center" role="status">
          <p>{{ current ? 'Calculate to update your odds.' : 'Check your inputs to see your odds.' }}</p>
        </div>
      </section>
    </div>
  </main>

  <footer class="wrap text-center">Fan-made calculator. World of Warcraft and its icons © Blizzard Entertainment.</footer>

  <dialog ref="dialog" class="frame" aria-labelledby="dialog-title" @click.self="dialog?.close()">
    <div class="dialog-body">
      <div class="flex items-center justify-between gap-2">
        <h2 id="dialog-title">{{ titles[modal] }}</h2>
        <button aria-label="Close dialog" class="close" @click="dialog?.close()"><BaseIcon name="close" /></button>
      </div>
      <div v-if="modal === 'items'" class="choices">
        <p class="muted">Retail solo estimates from Wowhead. You can change any rate.</p>
        <button v-for="item in items" :key="item.id" class="item flex items-center text-left w-full"
          :aria-pressed="selected.id === item.id" @click="select(item)">
          <img class="item-icon" :src="'./icons/' + item.id + '.jpg'" width="44" height="44" alt="">
          <span class="min-w-0 flex-1">
            <strong :class="{ epic: item !== custom }">{{ item.name }}</strong>
            <span class="block muted">{{ item.zone }}{{ item.boss ? ' — ' + item.boss : '' }}</span>
          </span>
          <span v-if="item !== custom">{{ item.rate }}%</span>
        </button>
      </div>
      <div v-else-if="modal === 'guide'" class="guide">
        <h3>Which runs count?</h3>
        <p>Count only kills that can award you the item. For a weekly raid, five runs can mean one kill each on five eligible characters. Check the difficulty and your <a href="https://us.forums.blizzard.com/en/wow/t/raid-bonus-roll-update/2341990">loot lockouts</a>.</p>
        <p v-if="selected.boss"><b>{{ selected.name }}</b> drops from {{ selected.boss }} in {{ selected.zone }}. Each character gets one eligible kill {{ selected.id === '32768' ? 'per day' : 'per week' }}.</p>
        <h3>What does the percentage mean?</h3>
        <p>With a fixed chance per eligible run, every roll is independent. A 1% drop has a 63.40% chance across 100 runs. After 100 misses, the next run still has a 1% chance.</p>
        <p>For a rate expressed as a fraction, the chance of at least one drop is <b>1 − (1 − rate)<sup>runs</sup></b>. Each milestone shows the first run and week that reach that chance.</p>
        <h3>When should I use a custom rate?</h3>
        <p>Presets are community estimates for solo runs in Retail. Use your personal chance of receiving the item. Adjust for group competition or an event with a known fixed bonus.</p>
        <p>Changing odds like <a href="https://us.forums.blizzard.com/en/wow/t/the-x-45-heartbreaker-chance-to-drop/2055599/78">first-attempt boosts</a>, bad luck protection and <a href="https://us.forums.blizzard.com/en/wow/t/bonus-roll-bug-fix/2296109/">changing loot pools</a> fall outside this model.</p>
      </div>
      <div v-else class="sharing">
        <p>{{ selected.name }} at {{ applied.rate }}% per run for {{ units(total, 'run') }}.</p>
        <label for="share-url">Plan link</label>
        <input ref="linkInput" id="share-url" class="inset w-full" readonly :value="shareLink" @click="linkInput?.select()">
        <button class="primary" @click="copy"><BaseIcon name="link" />Copy link</button>
        <p role="status" class="text-center">{{ copyStatus }}</p>
      </div>
    </div>
  </dialog>
</template>
