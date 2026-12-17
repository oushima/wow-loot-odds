<script setup lang="ts" vapor>
import { onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import BaseIcon from './BaseIcon.vue'
import CharacterStats from './CharacterStats.vue'
import type { CharacterPage } from './characters'
import { fallbackIcon, imageUrl } from './catalog'
import { count, units } from './odds'
import { database, nameKey, statsUpdates, type SavedPlan } from './plans'
import type { Overview, Side, StatsResponse } from './stats'

const emit = defineEmits<{ history: [plan: SavedPlan], back: [] }>()
const root = ref<HTMLElement>()
const stats = shallowRef<Overview>()
const characters = shallowRef<CharacterPage>()
const byCharacter = ref(false)
const failed = ref(false)
const refreshing = ref(false)
const sides = ['lucky', 'unlucky'] as const
const labels = { lucky: 'Luckiest drop', unlucky: 'Unluckiest drop' }
let worker: Worker | undefined
let channel: BroadcastChannel | undefined
let dialog: HTMLDialogElement | null

function stop() {
  worker?.terminate()
  worker = undefined
  channel?.close()
  channel = undefined
  dialog?.removeEventListener('close', stop)
}

function refresh() {
  worker?.terminate()
  if (byCharacter.value) stats.value = undefined
  else characters.value = undefined
  failed.value = false
  refreshing.value = true
  const task = new Worker(new URL('./stats.worker.ts', import.meta.url), { type: 'module' })
  worker = task
  task.onmessage = ({ data }: MessageEvent<StatsResponse>) => {
    if (worker !== task) return
    refreshing.value = false
    if ('error' in data) failed.value = true
    else if ('rows' in data) characters.value = data
    else stats.value = data
  }
  task.onerror = task.onmessageerror = () => {
    if (worker === task) failed.value = true
  }
  task.postMessage(byCharacter.value ? { page: characters.value?.page ?? 0 } : null)
}

function showRoster(show: boolean, page = 0) {
  if (refreshing.value || !worker) return
  byCharacter.value = show
  refreshing.value = true
  worker.postMessage(show ? { page } : null)
}

function cycle(side: Side, delta: 1 | -1) {
  worker?.postMessage({ side, delta })
}

async function view(name: string) {
  try {
    const saved = await (await database()).get('completed', nameKey(name))
    if (!worker || !dialog?.open) return
    if (saved?.obtained) emit('history', saved)
    else refresh()
  } catch { failed.value = true }
}

onMounted(() => {
  dialog = root.value!.closest('dialog')
  dialog?.addEventListener('close', stop)
  channel = statsUpdates()
  if (channel) channel.onmessage = refresh
  refresh()
})
onBeforeUnmount(stop)
</script>

<template>
  <div ref="root" class="farming-stats">
    <div class="plan-sections stat-sections" role="group" aria-label="Farming stats view">
      <button type="button" :aria-pressed="!byCharacter" :disabled="refreshing || failed" @click="showRoster(false)">Overview</button>
      <button type="button" :aria-pressed="byCharacter" :disabled="refreshing || failed" @click="showRoster(true)">Characters</button>
    </div>
    <template v-if="failed">
      <p class="error" role="alert">Could not read completed plans. Check this browser’s site storage.</p>
      <button type="button" class="game-button" @click="refresh">Try again</button>
    </template>
    <template v-else-if="byCharacter">
      <CharacterStats v-if="characters" :data="characters" :busy="refreshing" @page="showRoster(true, $event)" />
      <p v-else role="status">Counting character attempts</p>
    </template>
    <p v-else-if="!stats" role="status">Counting completed plans</p>
    <template v-else>
      <dl class="lifetime comparison stat-totals" aria-live="polite">
        <div><dt>Items obtained</dt><dd>{{ count(stats.items) }}</dd></div>
        <div><dt>Total attempts</dt><dd>{{ count(stats.attempts) }}</dd></div>
        <div><dt>Avg. per item</dt><dd>{{ stats.average }}</dd></div>
      </dl>
      <template v-if="stats.items">
        <div class="stat-counts">
          <span class="lucky">{{ count(stats.counts.lucky) }} lucky</span>
          <span>{{ count(stats.counts.even) }} as expected</span>
          <span class="unlucky">{{ count(stats.counts.unlucky) }} unlucky</span>
        </div>
        <section v-for="side in sides" :key="side" class="stat-drop" :class="side">
          <div class="flex items-center justify-between gap-1">
            <h3>{{ labels[side] }}</h3>
            <div v-if="stats[side] && stats[side].tied > 1" class="paging flex items-center">
              <button type="button" class="previous" :disabled="refreshing" :aria-label="'Previous tied ' + side + ' drop'" @click="cycle(side, -1)"></button>
              <span aria-live="polite">{{ stats[side].index + 1 }} of {{ count(stats[side].tied) }} tied</span>
              <button type="button" class="next" :disabled="refreshing" :aria-label="'Next tied ' + side + ' drop'" @click="cycle(side, 1)"></button>
            </div>
          </div>
          <button v-if="stats[side]" type="button" :key="stats[side].name" class="stat-link item inset"
            :aria-label="'View history for ' + stats[side].name" :aria-describedby="'record-' + side"
            @click="view(stats[side].name)">
            <img class="item-icon" :src="imageUrl(stats[side].item)" alt="" width="44" height="44"
              referrerpolicy="no-referrer" @error="fallbackIcon">
            <span class="min-w-0" :id="'record-' + side">
              <strong class="block" :class="'quality-' + stats[side].item.quality">{{ stats[side].item.id === 'custom' ? stats[side].name : stats[side].item.name }}</strong>
              <small v-if="stats[side].item.id !== 'custom' && stats[side].item.name !== stats[side].name" class="block">{{ stats[side].name }}</small>
              <span class="muted block">{{ stats[side].character }} · {{ stats[side].boss }}</span>
              <span class="stat-rate block">{{ stats[side].actual }} {{ stats[side].actual === '1' ? 'attempt' : 'attempts' }} · <span>{{ stats[side].expected }} expected</span></span>
              <span class="luck-label" :class="side">{{ stats[side].difference }}</span>
            </span>
            <BaseIcon name="right" />
          </button>
          <p v-else class="muted">{{ side === 'lucky' ? 'No drops took fewer attempts than expected.' : 'No drops took more attempts than expected.' }}</p>
        </section>
        <p class="muted">One item per completed plan. Luck compares actual and expected attempts by percentage.</p>
        <p v-if="stats.counts.invalid" class="muted">{{ units(stats.counts.invalid, 'drop') }} included in totals but excluded from rankings. Check the saved rates.</p>
      </template>
      <p v-else class="empty">Mark an item as obtained to see your farming stats.</p>
      <p v-if="stats.skipped" class="error" role="alert">Skipped {{ units(stats.skipped, 'unreadable plan') }}.</p>
    </template>
    <button type="button" class="game-button w-full" aria-label="Back to Completed" @click="emit('back')">Completed plans</button>
  </div>
</template>
