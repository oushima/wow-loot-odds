<script setup lang="ts" vapor>
import { computed, onMounted, ref, shallowRef } from 'vue'
import BaseIcon from './BaseIcon.vue'
import LuckComparison from './LuckComparison.vue'
import { fallbackIcon, imageUrl } from './catalog'
import { trackedDrop } from './acquisition'
import { totals } from './history'
import { obtainedDate, outcomeStats } from './obtained'
import { count, units, weeklyPercent } from './odds'
import { PlanError, readHistory, storageError, type SavedPlan } from './plans'
import { weekStart } from './weekly'

const props = defineProps<{ name: string, now: number, fromStats: boolean }>()
const emit = defineEmits<{ changed: [plan: SavedPlan], checklist: [], back: [] }>()
const data = shallowRef<Awaited<ReturnType<typeof readHistory>>>()
const loading = ref(false)
const error = ref('')
const expanded = ref<number>()
const scroll = ref<HTMLElement>()
const calendar = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
const drop = computed(() => data.value?.saved.obtained)
const summary = computed(() => data.value ? outcomeStats(data.value.plan) : { attempts: 0, chance: '0%' })
const rows = computed(() => data.value?.rows.map(row => {
  const { attempts, logMiss } = totals(row)
  const date = calendar.format(row.week)
  return { ...row, date, current: !drop.value && row.week === weekStart(row.region, props.now),
    attempts, chance: weeklyPercent(logMiss, 1), cumulative: weeklyPercent(row.through.logMiss, 1) }
}))

async function load(page: number) {
  if (loading.value) return
  loading.value = true
  error.value = ''
  try {
    const next = await readHistory(props.name, page)
    data.value = next
    emit('changed', next.saved)
    expanded.value = next.rows.length ? 0 : undefined
    scroll.value?.scrollTo(0, 0)
  } catch (reason) {
    error.value = reason instanceof PlanError ? reason.message : storageError
  } finally {
    loading.value = false
  }
}

onMounted(() => load(0))
</script>

<template>
  <div class="kill-log checklist">
    <template v-if="data">
      <div class="weekly-heading flex items-center gap-3">
        <img :src="imageUrl(data.saved.item)" class="item-icon" alt="" width="42" height="42" referrerpolicy="no-referrer" @error="fallbackIcon">
        <div class="min-w-0">
          <h3>{{ data.saved.name }}</h3>
          <span class="muted" v-if="data.saved.item.name !== data.saved.name">{{ data.saved.item.name }}</span>
          <span class="muted block" v-if="trackedDrop(data.saved.item)">{{ trackedDrop(data.saved.item) }}</span>
        </div>
      </div>
      <div v-if="drop" class="drop-record">
        <div class="flex items-center gap-2"><BaseIcon name="trophy" />Obtained {{ obtainedDate(drop.at) }}</div>
        <strong>{{ drop.character }} · {{ drop.boss }}</strong>
        <small>{{ drop.profile ? drop.profile.className + ' · ' : '' }}{{ drop.detail }}</small>
      </div>
      <LuckComparison v-if="drop" :plan="data.plan" :cumulative="summary.chance" />
      <dl v-else class="lifetime">
        <div><dt>Total attempts</dt><dd>{{ count(summary.attempts) }}</dd></div>
        <div><dt>Cumulative chance</dt><dd>{{ summary.chance }}</dd></div>
      </dl>
      <p v-if="drop" class="muted">Cumulative chance covers {{ units(summary.attempts, 'recorded attempt') }}, including the winning kill.</p>
      <p v-else class="muted">Chance of at least one drop across all recorded attempts, including this week. Past misses leave your next roll unchanged.</p>
      <div v-if="data.weeks" ref="scroll" class="roster source-scroll">
        <div class="week-line log-head"><span>Week starting</span><span>Kills</span><span>Chance</span></div>
        <div v-for="(row, index) in rows" :key="row.through.attempts" class="log-row">
          <button class="week-line" type="button" :aria-expanded="expanded === index"
            @click="expanded = expanded === index ? undefined : index">
            <span class="week-date"><BaseIcon name="right" /><span>{{ row.date }}
              <small>{{ row.region.toUpperCase() }}{{ row.current ? ' · This week' : '' }}</small>
            </span></span>
            <span>{{ count(row.attempts) }}</span>
            <strong>{{ row.chance }}</strong>
          </button>
          <div v-if="expanded === index" class="rolls">
            <div v-for="(roll, i) in row.entries" :key="i" class="roll">
              <div><strong>{{ roll.character }} · {{ roll.boss }}</strong><small>{{ roll.profile ? roll.profile.className + ' · ' : '' }}{{ roll.detail }}</small></div>
              <span>{{ count(roll.count) }} × {{ roll.rate }}%</span>
            </div>
            <div class="through">Through this week <strong>{{ units(row.through.attempts, 'attempt') }} · {{ row.cumulative }}</strong></div>
          </div>
        </div>
      </div>
      <p v-else-if="!drop" class="empty">No attempts logged yet. Tick off a kill in the weekly checklist to start your history.</p>
      <div v-if="data.pages > 1" class="paging flex items-center justify-center gap-2">
        <button type="button" class="previous" aria-label="Newer weeks" :disabled="loading || !data.page" @click="load(data.page - 1)"></button>
        <span>Page {{ data.page + 1 }} of {{ data.pages }}</span>
        <button type="button" class="next" aria-label="Older weeks" :disabled="loading || data.page + 1 === data.pages" @click="load(data.page + 1)"></button>
      </div>
    </template>
    <p v-else-if="loading" role="status">Loading kill history</p>
    <p v-if="error" role="alert" class="error">{{ error }}</p>
    <div class="week-foot flex items-center justify-between gap-2">
      <button v-if="!drop" type="button" class="game-button" @click="emit('checklist')">Weekly checklist</button>
      <button type="button" class="game-button" :aria-label="fromStats ? 'Back to farming stats' : drop ? 'Back to Completed' : 'Back to My plans'"
        @click="emit('back')">{{ fromStats ? 'Farming stats' : drop ? 'Completed plans' : 'My plans' }}</button>
    </div>
  </div>
</template>
