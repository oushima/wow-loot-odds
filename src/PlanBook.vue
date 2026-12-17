<script setup lang="ts" vapor>
import { computed, nextTick, onMounted, ref, shallowRef } from 'vue'
import { editions, fallbackIcon, imageUrl } from './catalog'
import { trackedDrop } from './acquisition'
import { scheduleFromLink, units } from './odds'
import { fullName, type Profile } from './roster'
import CharacterRoster from './CharacterRoster.vue'
import type { TransferResult } from './backup'
import { obtainedDate } from './obtained'
import { weeklyTotal } from './weekly'
import WeeklyProgress from './WeeklyProgress.vue'
import HistoryLink from './HistoryLink.vue'
import LuckComparison from './LuckComparison.vue'
import {
  deletePlan, nameKey, openPlan, PlanError, renamePlan, savedPlans, savePlan, setObtained, storageError,
  type LoadedPlan, type SavedPlan, type Snapshot,
} from './plans'
import BaseIcon from './BaseIcon.vue'

const props = defineProps<{
  saving: boolean
  completed: boolean
  current?: Snapshot
  active?: SavedPlan
  now: number
}>()
const emit = defineEmits<{
  saved: [plan: LoadedPlan]
  loaded: [plan: LoadedPlan]
  track: [plan: SavedPlan]
  history: [plan: SavedPlan]
  stats: []
  roster: []
  obtain: [plan: SavedPlan]
  changed: [previous: SavedPlan, next?: SavedPlan]
  resume: [name: string]
  cancel: []
  busy: [value: boolean]
}>()

const plans = shallowRef<LoadedPlan[]>([])
const completed = ref(props.completed)
const hasAny = ref(false)
const hasRoster = ref(false)
const pages = ref<string[]>([])
const nextPage = ref<string>()
const skipped = ref(false)
const action = ref<'list' | 'save' | 'rename' | 'remove' | 'reopen'>(props.saving ? 'save' : 'list')
const target = shallowRef<SavedPlan>()
const title = ref(props.active?.name ?? props.current?.item.name ?? '')
const field = ref<HTMLInputElement>()
const backupFile = ref<HTMLInputElement>()
const busy = ref(false)
const loading = ref(!props.saving)
const message = ref('')
const error = ref('')
const updating = computed(() => action.value === 'save' && props.active
  && nameKey(props.active.name) === nameKey(title.value))
const editing = computed(() => action.value === 'rename' || action.value === 'save')
const schedule = computed(() => props.current && scheduleFromLink(props.current.query))
const choosing = ref(false)
const chooseButton = ref<HTMLButtonElement>()
const lineup = shallowRef<Profile[]>()
const assigned = computed(() => Object.values(props.active?.weekly?.profiles ?? {}))
const preview = computed(() => {
  const count = schedule.value?.characters ?? 0
  const members = lineup.value ?? Object.entries(props.active?.weekly?.profiles ?? {})
    .filter(([slot]) => Number(slot) <= count).map(([, member]) => member)
  return members.slice(0, 4).map(fullName).join(' · ') + (members.length > 4 ? ' and ' + (members.length - 4) + ' more' : '')
})

async function finishSelection(members?: Profile[]) {
  if (members) lineup.value = members
  choosing.value = false
  await nextTick()
  chooseButton.value?.focus({ preventScroll: true })
}

async function focusName() {
  await nextTick()
  field.value?.focus({ preventScroll: true })
  field.value?.select()
}

function list() {
  target.value = undefined
  action.value = 'list'
  error.value = ''
}

function begin(mode: 'save' | 'rename' | 'remove' | 'reopen', plan?: SavedPlan) {
  lineup.value = undefined
  target.value = plan
  title.value = plan?.name ?? props.active?.name ?? props.current?.item.name ?? ''
  error.value = ''
  message.value = ''
  action.value = mode
  if (editing.value) focusName()
}

async function run(operation: () => Promise<void>) {
  if (busy.value) return
  busy.value = true
  emit('busy', true)
  error.value = ''
  message.value = ''
  try {
    await operation()
  } catch (reason) {
    message.value = ''
    error.value = reason instanceof PlanError ? reason.message : storageError
  } finally {
    busy.value = false
    emit('busy', false)
    loading.value = false
  }
}

async function refresh(path: string[] = [], done = completed.value) {
  const page = await savedPlans(path.at(-1), done)
  completed.value = done
  hasAny.value = page.hasAny
  hasRoster.value = page.hasRoster
  plans.value = page.plans
  nextPage.value = page.next
  skipped.value = page.skipped
  pages.value = path
}

function section(done: boolean) {
  if (done !== completed.value) run(() => refresh([], done))
}

function transfer(file: File | null) {
  run(async () => {
    message.value = file ? 'Checking backup' : 'Preparing backup'
    const worker = new Worker(new URL('./backup.worker.ts', import.meta.url), { type: 'module' })
    let result: TransferResult
    try {
      result = await new Promise<TransferResult>((resolve, reject) => {
        worker.onmessage = event => resolve(event.data)
        worker.onerror = worker.onmessageerror = () => reject(new PlanError('Could not process this backup. Try again.'))
        worker.postMessage(file)
      })
    } finally {
      worker.terminate()
      message.value = ''
    }
    if ('error' in result) throw new PlanError(result.error)
    if ('file' in result) {
      const link = document.createElement('a')
      const url = URL.createObjectURL(result.file)
      link.href = url
      // KEEP: UTC filenames showed yesterday after local midnight. The backup
      // browser test exports across a date boundary in Amsterdam.
      const now = new Date()
      const date = [now.getFullYear(), now.getMonth() + 1, now.getDate()]
        .map(n => String(n).padStart(2, '0')).join('-')
      link.download = 'wow-loot-odds-' + date + '.json'
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 60000)
      message.value = 'Exported ' + units(result.count, 'plan') + (result.rosterCount ? ' and ' + units(result.rosterCount, 'character') : '') + '.'
      if (result.skipped) error.value = 'Skipped ' + units(result.skipped, 'unreadable plan') + '.'
      return
    }
    if (result.resume) emit('resume', result.resume)
    await refresh([], result.onlyCompleted ?? completed.value)
    message.value = 'Imported ' + units(result.added, 'plan') + '.'
    if (result.rosterAdded) message.value += ' Added ' + units(result.rosterAdded, 'character') + '.'
    if (result.rosterSkipped) message.value += ' Kept ' + units(result.rosterSkipped, 'existing character') + '.'
    if (result.renamed) message.value += ' Renamed ' + units(result.renamed, 'plan') + ' to keep both versions.'
    if (result.duplicates) message.value += ' Skipped ' + units(result.duplicates, 'duplicate') + '.'
    if (result.resume) message.value += ' “' + result.resume + '” will open on your next visit.'
  })
}

function importFile() {
  const input = backupFile.value
  const file = input?.files?.[0]
  if (!input || !file) return
  input.value = ''
  transfer(file)
}

function turnPage(forward: boolean) {
  const key = nextPage.value
  if (forward && !key) return
  run(() => refresh(forward && key ? [...pages.value, key] : pages.value.slice(0, -1)))
}

function load(record: LoadedPlan) {
  run(async () => {
    emit('loaded', await openPlan(record.saved))
  })
}

function submit() {
  if (editing.value && !title.value.trim()) return
  run(async () => {
    if (action.value === 'save' && props.current) {
      const saved = await savePlan(title.value, props.current, props.active, lineup.value)
      emit('saved', saved)
      return
    }
    const plan = target.value
    if (!plan) return
    const operation = action.value
    if (operation === 'rename') {
      const renamed = await renamePlan(plan, title.value)
      emit('changed', plan, renamed)
    } else if (operation === 'reopen') {
      await setObtained(plan)
    } else if (operation === 'remove') {
      await deletePlan(plan)
      emit('changed', plan)
    } else return
    // KEEP: WebKit showed the deleted row alongside the success message
    // while the list reloaded. See verifyPlans in tests/plans.mjs.
    await refresh([], operation === 'reopen' ? false : completed.value)
    list()
    message.value = operation === 'rename' ? 'Plan renamed.'
      : operation === 'reopen' ? 'Plan moved back to Active.' : 'Plan deleted.'
  })
}

onMounted(() => {
  if (props.saving) focusName()
  else run(refresh)
})
</script>

<template>
  <div class="plan-book">
    <p v-if="action === 'save' && !choosing" class="muted">The last plan you save or open loads on your next visit. Clearing site data removes saved plans.</p>
    <template v-if="action === 'list'">
      <div class="backups">
        <p class="muted">Export your plans and roster before switching devices or clearing site data. Import keeps existing entries.</p>
        <div class="grid grid-cols-2 gap-2">
          <button type="button" class="game-button" :disabled="busy || !(hasAny || hasRoster)"
            @click="transfer(null)"><BaseIcon name="download" />Export all</button>
          <button type="button" class="game-button" :disabled="busy"
            @click="backupFile?.click()"><BaseIcon name="upload" />Import plans</button>
        </div>
        <input ref="backupFile" type="file" hidden accept=".json,application/json" aria-label="Farming plan backup" @change="importFile">
        <p v-if="message" role="status">{{ message }}</p>
        <p v-if="error" class="error" role="alert">{{ error }}</p>
      </div>
      <div class="plan-sections plan-nav" role="group" aria-label="Farming plans">
        <button type="button" :aria-pressed="!completed" :disabled="busy" @click="section(false)">Active</button>
        <button type="button" :aria-pressed="completed" :disabled="busy" @click="section(true)">
          <BaseIcon name="trophy" />Completed
        </button>
        <button type="button" aria-label="Character roster" :disabled="busy" @click="emit('roster')">
          <BaseIcon name="roster" />Roster
        </button>
        <button type="button" aria-label="Farming stats" :disabled="busy" @click="emit('stats')">
          <BaseIcon name="chart" />Stats
        </button>
      </div>
      <p v-if="loading" role="status">Loading plans</p>
      <p v-else-if="!plans.length && !error && !skipped" class="empty">{{ completed ? 'No completed plans yet.' : hasAny ? 'No active plans.' : 'No saved plans yet.' }}</p>
      <div v-else-if="plans.length" class="plan-list">
        <div v-for="(record, index) in plans" :key="record.saved.name" class="plan-row">
          <button type="button" class="item flex items-center text-left" :aria-label="(completed ? 'View drop for ' : 'Open ') + record.saved.name"
            :aria-describedby="completed ? 'plan-luck-' + index : undefined"
            :aria-current="active?.name === record.saved.name && current?.query === record.saved.query ? 'true' : undefined"
            :disabled="busy" @click="completed ? emit('history', record.saved) : load(record)">
            <img class="item-icon" :src="imageUrl(record.saved.item)" alt="" width="42" height="42"
              referrerpolicy="no-referrer" @error="fallbackIcon">
            <span class="min-w-0">
              <strong class="block">{{ record.saved.name }}</strong>
              <span class="muted block">{{ record.saved.item.name === record.saved.name ? editions[record.saved.item.edition] : record.saved.item.name + ' (' + editions[record.saved.item.edition] + ')' }}</span>
              <span class="muted block" v-if="trackedDrop(record.saved.item)">{{ trackedDrop(record.saved.item) }}</span>
              <template v-if="record.saved.obtained">
                <span class="winner block">{{ record.saved.obtained.character }} · {{ record.saved.obtained.boss }}</span>
                <span class="muted block">{{ obtainedDate(record.saved.obtained.at) }}</span>
                <LuckComparison :plan="record" :description-id="'plan-luck-' + index" />
              </template>
              <template v-else>
                <span class="muted block">{{ units(record.schedule.characters, 'character') }} for {{ units(record.schedule.weeks, 'week') }}</span>
                <span v-if="'kills' in record.schedule" class="muted block">{{ units(record.schedule.kills.length, 'source') }}</span>
                <span v-else-if="record.source" class="muted block">{{ record.source.boss }}</span>
              </template>
            </span>
          </button>
          <button v-if="!completed" type="button" class="track-plan" :aria-label="'Weekly checklist for ' + record.saved.name"
            :disabled="busy" @click="emit('track', record.saved)">
            <WeeklyProgress :summary="weeklyTotal(record, now)" />
          </button>
          <HistoryLink :plan="record" :disabled="busy" @open="emit('history', $event)" />
          <div class="drop-actions">
            <button type="button" :disabled="busy" :aria-label="(completed ? 'Edit drop for ' : 'Mark as obtained for ') + record.saved.name"
              @click="emit('obtain', record.saved)"><BaseIcon name="trophy" />{{ completed ? 'Edit drop' : 'Mark as obtained' }}</button>
            <button v-if="completed" type="button" :disabled="busy" :aria-label="'Reopen ' + record.saved.name" @click="begin('reopen', record.saved)">Reopen</button>
          </div>
          <div class="plan-tools flex">
            <button type="button" :aria-label="'Rename ' + record.saved.name" title="Rename plan"
              :disabled="busy" @click="begin('rename', record.saved)"><BaseIcon name="edit" /></button>
            <button type="button" :aria-label="'Delete ' + record.saved.name" title="Delete plan"
              :disabled="busy" @click="begin('remove', record.saved)"><BaseIcon name="trash" /></button>
          </div>
        </div>
      </div>
      <p v-if="skipped" class="muted">Some entries could not be read. Other plans are still available.</p>
      <div v-if="nextPage || pages.length" class="paging flex items-center justify-center gap-2">
        <button type="button" class="previous" aria-label="Previous plans" :disabled="!pages.length || busy" @click="turnPage(false)"></button>
        <span>Page {{ pages.length + 1 }}</span>
        <button type="button" class="next" aria-label="More plans" :disabled="!nextPage || busy" @click="turnPage(true)"></button>
      </div>
      <button v-if="current && !loading && !completed" type="button" class="game-button w-full" :disabled="busy"
        @click="begin('save')">Save current plan</button>
    </template>
    <CharacterRoster v-else-if="choosing && schedule" :schedule="schedule" :lineup="lineup ?? assigned"
      @apply="finishSelection" @cancel="finishSelection()" @busy="emit('busy', $event)" />
    <form v-else @submit.prevent="submit">
      <template v-if="editing">
        <label class="field-label block" for="plan-name">{{ action === 'rename' ? 'New plan name' : 'Plan name' }}</label>
        <input ref="field" id="plan-name" class="inset w-full" v-model="title" autocomplete="off" :disabled="busy">
        <p v-if="action === 'save' && active" class="muted">Use a different name to save a separate copy.</p>
        <div v-if="action === 'save' && schedule" class="plan-lineup">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <strong class="field-label">{{ units(lineup?.length ?? schedule.characters, 'character') }} per week</strong>
            <button type="button" ref="chooseButton" class="roster-link" :disabled="busy" @click="choosing = true; error = ''">
              <BaseIcon name="roster" />Choose characters
            </button>
          </div>
          <p v-if="preview" class="muted">{{ preview }}</p>
          <p v-else class="muted">Choose from your roster to set the count automatically.</p>
          <p v-if="lineup && updating" class="muted">Only selected characters will be on the checklist. Past kills stay in history.</p>
          <button v-if="lineup" type="button" class="clear-member" :disabled="busy" @click="lineup = undefined">Undo selection</button>
        </div>
      </template>
      <p v-else-if="action === 'reopen'">Move <strong>{{ target?.name }}</strong> back to Active? This removes the drop record and keeps your checklist and kill history.</p>
      <p v-else>Delete <strong>{{ target?.name }}</strong> and its kill history from this browser?</p>
      <div class="plan-buttons flex gap-2 justify-end">
        <button type="button" class="game-button" :disabled="busy"
          @click="saving ? emit('cancel') : list()">Cancel</button>
        <button type="submit" class="game-button" :disabled="busy || (editing && !title.trim())">
          {{ action === 'remove' ? 'Delete' : action === 'reopen' ? 'Reopen' : action === 'rename' ? 'Rename' : updating ? 'Update plan' : 'Save' }}
        </button>
      </div>
    </form>
    <p v-if="action !== 'list' && error" class="error" role="alert">{{ error }}</p>
  </div>
</template>
