<script setup lang="ts" vapor>
import { computed, nextTick, onMounted, ref, shallowRef } from 'vue'
import { editions, fallbackIcon, imageUrl } from './catalog'
import { units } from './odds'
import {
  deletePlan, nameKey, openPlan, PlanError, renamePlan, savedPlans, savePlan, storageError,
  type LoadedPlan, type SavedPlan, type Snapshot,
} from './plans'
import BaseIcon from './BaseIcon.vue'

const props = defineProps<{
  saving: boolean
  current?: Snapshot
  active?: SavedPlan
}>()
const emit = defineEmits<{
  saved: [plan: SavedPlan]
  loaded: [plan: LoadedPlan]
  changed: [previous: SavedPlan, next?: SavedPlan]
  cancel: []
  busy: [value: boolean]
}>()

const plans = shallowRef<LoadedPlan[]>([])
const pages = ref<string[]>([])
const nextPage = ref<string>()
const skipped = ref(false)
const action = ref<'list' | 'save' | 'rename' | 'remove'>(props.saving ? 'save' : 'list')
const target = shallowRef<SavedPlan>()
const title = ref(props.active?.name ?? props.current?.item.name ?? '')
const field = ref<HTMLInputElement>()
const busy = ref(false)
const loading = ref(!props.saving)
const message = ref('')
const error = ref('')
const updating = computed(() => action.value === 'save' && props.active
  && nameKey(props.active.name) === nameKey(title.value))
const editing = computed(() => action.value === 'rename' || action.value === 'save')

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

function begin(mode: 'save' | 'rename' | 'remove', plan?: SavedPlan) {
  target.value = plan
  title.value = plan?.name ?? props.active?.name ?? props.current?.item.name ?? ''
  error.value = ''
  message.value = ''
  action.value = mode
  if (mode !== 'remove') focusName()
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
    error.value = reason instanceof PlanError ? reason.message : storageError
  } finally {
    busy.value = false
    emit('busy', false)
    loading.value = false
  }
}

async function refresh(path: string[] = []) {
  const page = await savedPlans(path.at(-1))
  plans.value = page.plans
  nextPage.value = page.next
  skipped.value = page.skipped
  pages.value = path
}

function turnPage(forward: boolean) {
  const key = nextPage.value
  if (forward && !key) return
  run(() => refresh(forward && key ? [...pages.value, key] : pages.value.slice(0, -1)))
}

function load(record: LoadedPlan) {
  run(async () => {
    await openPlan(record.saved)
    emit('loaded', record)
  })
}

function submit() {
  if (editing.value && !title.value.trim()) return
  run(async () => {
    if (action.value === 'save' && props.current) {
      const saved = await savePlan(title.value, props.current, updating.value ? props.active : undefined)
      emit('saved', saved)
      return
    }
    const plan = target.value
    if (!plan) return
    if (action.value === 'rename') {
      const renamed = await renamePlan(plan, title.value)
      emit('changed', plan, renamed)
      message.value = 'Plan renamed.'
    } else if (action.value === 'remove') {
      await deletePlan(plan)
      emit('changed', plan)
      message.value = 'Plan deleted.'
    }
    list()
    await refresh()
  })
}

onMounted(() => {
  if (props.saving) focusName()
  else run(refresh)
})
</script>

<template>
  <div class="plan-book">
    <p class="muted">The last plan you save or open loads on your next visit. Plans stay in this browser. Clearing site data removes them.</p>
    <template v-if="action === 'list'">
      <p v-if="loading" role="status">Loading plans</p>
      <p v-else-if="!plans.length && !error && !skipped" class="empty">No saved plans yet.</p>
      <div v-else-if="plans.length" class="plan-list">
        <div v-for="record in plans" :key="record.saved.name" class="plan-row">
          <button type="button" class="item flex items-center text-left" :aria-label="'Open ' + record.saved.name"
            :aria-current="active?.name === record.saved.name && current?.query === record.saved.query ? 'true' : undefined"
            :disabled="busy" @click="load(record)">
            <img class="item-icon" :src="imageUrl(record.saved.item)" alt="" width="42" height="42"
              referrerpolicy="no-referrer" @error="fallbackIcon">
            <span class="min-w-0">
              <strong class="block">{{ record.saved.name }}</strong>
              <span class="muted block">{{ record.saved.item.name === record.saved.name ? editions[record.saved.item.edition] : record.saved.item.name + ' (' + editions[record.saved.item.edition] + ')' }}</span>
              <span class="muted block">{{ units(record.schedule.characters, 'character') }} for {{ units(record.schedule.weeks, 'week') }}</span>
              <span v-if="'kills' in record.schedule" class="muted block">{{ units(record.schedule.kills.length, 'source') }}</span>
              <span v-else-if="record.source" class="muted block">{{ record.source.boss }}</span>
            </span>
          </button>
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
      <button v-if="current && !loading && !error" type="button" class="game-button w-full" :disabled="busy"
        @click="begin('save')">Save current plan</button>
    </template>
    <form v-else @submit.prevent="submit">
      <template v-if="editing">
        <label class="field-label block" for="plan-name">{{ action === 'rename' ? 'New plan name' : 'Plan name' }}</label>
        <input ref="field" id="plan-name" class="inset w-full" v-model="title" autocomplete="off" :disabled="busy">
        <p v-if="action === 'save' && active" class="muted">Use a different name to save a separate copy.</p>
      </template>
      <p v-else>Delete <strong>{{ target?.name }}</strong> from this browser?</p>
      <div class="plan-buttons flex gap-2 justify-end">
        <button type="button" class="game-button" :disabled="busy"
          @click="saving ? emit('cancel') : list()">Cancel</button>
        <button type="submit" class="game-button" :disabled="busy || (editing && !title.trim())">
          {{ action === 'remove' ? 'Delete' : action === 'rename' ? 'Rename' : updating ? 'Update plan' : 'Save' }}
        </button>
      </div>
    </form>
    <p v-if="message" role="status">{{ message }}</p>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
  </div>
</template>
