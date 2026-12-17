<script setup lang="ts" vapor>
import { computed, nextTick, onMounted, ref, shallowReactive, shallowRef, watch } from 'vue'
import { forecast, maxCount, units, weeklyPercent, type Schedule } from './odds'
import BaseIcon from './BaseIcon.vue'
import ItemFilter from './ItemFilter.vue'
import { changeProfile, PlanError, rosterPage, storageError } from './plans'
import {
  classColors, classIcon, classOptions, copyProfile, fullName, profileKey,
  type ClassName, type Profile,
} from './roster'

const props = defineProps<{
  picking?: boolean
  current?: Profile
  suggestion?: string
  assigned?: Record<string, Profile>
  characterSlot?: number
  schedule?: Schedule
  lineup?: Profile[]
}>()
const emit = defineEmits<{ select: [profile?: Profile], apply: [members: Profile[]], cancel: [], busy: [value: boolean] }>()
const mode = ref<'list' | 'form' | 'remove'>('list')
const target = shallowRef<Profile>()
const name = ref('')
const realm = ref('')
const className = ref('')
const nameField = ref<HTMLInputElement>()
const search = ref('')
const busy = ref(false)
const loading = ref(true)
const error = ref('')
const message = ref('')
const members = shallowRef<Profile[]>([])
const pages = ref<string[]>([])
const nextPage = ref<string>()
let serial = 0
const selected = shallowReactive(new Map(props.lineup?.map(member => [profileKey(member), member])))
const review = shallowRef<Profile[]>()
const reviewPage = ref(0)
const displayed = computed(() => review.value?.slice(reviewPage.value * 6, reviewPage.value * 6 + 6) ?? members.value)
const perCharacter = computed(() => props.schedule && forecast({ ...props.schedule, characters: 1 }))
const selectionSummary = computed(() => {
  const farm = perCharacter.value
  const count = selected.size
  if (!farm || !count) return 'Select characters to set the weekly count.'
  return units(count, 'character') + ' · ' + units(farm.attempts * count, 'run') + ' · '
    + weeklyPercent(farm.logMiss, count) + ' per week'
})

function toggle(member: Profile) {
  const key = profileKey(member)
  if (!selected.delete(key)) selected.set(key, member)
}

function showSelection() {
  reviewPage.value = 0
  review.value = review.value ? undefined : [...selected.values()]
}

async function selectAll() {
  const term = search.value
  const request = ++serial
  loading.value = true
  try {
    const result = await rosterPage(term, undefined, maxCount)
    if (request !== serial) return
    if (result.next) throw new PlanError('Narrow your search before selecting all.')
    for (const member of result.profiles) selected.set(profileKey(member), member)
  } catch (reason) {
    if (request === serial) error.value = reason instanceof PlanError ? reason.message : storageError
  } finally {
    if (request === serial) loading.value = false
  }
}

async function load(path: string[] = []) {
  const request = ++serial
  loading.value = true
  error.value = ''
  try {
    const result = await rosterPage(search.value, path.at(-1))
    if (request !== serial) return
    members.value = result.profiles
    pages.value = path
    nextPage.value = result.next
  } catch {
    if (request === serial) error.value = storageError
  } finally {
    if (request === serial) loading.value = false
  }
}

function edit(member?: Profile) {
  target.value = member
  name.value = member?.name ?? props.suggestion ?? ''
  realm.value = member?.realm ?? props.current?.realm ?? ''
  className.value = member?.className ?? ''
  error.value = ''
  mode.value = 'form'
  nextTick(() => nameField.value?.focus({ preventScroll: true }))
}

function inUse(member: Profile) {
  if (!props.assigned) return false
  return Object.entries(props.assigned).some(([slot, row]) =>
    Number(slot) !== props.characterSlot && profileKey(member) === profileKey(row))
}

function cancelEdit() {
  error.value = ''
  message.value = ''
  mode.value = 'list'
}

async function submit() {
  if (busy.value) return
  const previous = target.value
  const next = mode.value === 'remove' ? undefined
    : { name: name.value.trim(), realm: realm.value.trim(), className: className.value as ClassName }
  busy.value = true
  emit('busy', true)
  error.value = ''
  let choice: Profile | undefined
  try {
    await changeProfile(previous, next)
    mode.value = 'list'
    if (props.picking && next && !previous && !inUse(next)) {
      choice = next
    } else {
      if (props.schedule && next) {
        review.value = undefined
        selected.set(profileKey(next), next)
      }
      message.value = next ? fullName(next) + (previous ? ' updated.' : ' added.') : 'Character removed.'
      if (search.value) search.value = ''
      else await load()
    }
  } catch (reason) {
    error.value = reason instanceof PlanError ? reason.message : storageError
  } finally {
    busy.value = false
    emit('busy', false)
  }
  if (choice) emit('select', choice)
}

watch(search, () => { message.value = ''; load() })
onMounted(() => load())
</script>

<template>
  <div class="character-book" :class="{ 'bulk-roster': schedule }">
    <template v-if="mode === 'list'">
      <div v-if="schedule" class="lineup-title">
        <h3>Choose characters</h3>
        <button type="button" class="roster-link" @click="edit()"><BaseIcon name="roster" />Add character</button>
      </div>
      <h3 v-else-if="picking">{{ characterSlot ? 'Choose character ' + characterSlot : 'Choose from roster' }}</h3>
      <p v-else class="muted">Save characters once and choose them from any weekly checklist or drop form.</p>
      <input v-if="!review && (search || members.length || pages.length)" type="search" class="inset w-full" aria-label="Search roster"
        v-model="search" placeholder="Search by character name" autocomplete="off">
      <div v-if="schedule && (review || members.length || selected.size || search)" class="lineup-tools">
        <button v-if="!review" type="button" :disabled="loading || !members.length" @click="selectAll">{{ search ? 'Select matches' : 'Select all' }}</button>
        <button type="button" :disabled="loading || (!review && !selected.size)" @click="showSelection">{{ review ? 'Back to roster' : 'Selected (' + selected.size + ')' }}</button>
        <button type="button" :disabled="loading || !selected.size" @click="selected.clear(); review = undefined">Clear all</button>
      </div>
      <p v-if="message" role="status">{{ message }}</p>
      <p v-if="loading && !members.length" role="status">Loading characters</p>
      <p v-else-if="!displayed.length && !error" class="empty">{{ search ? 'No matching characters.' : 'No characters saved yet.' }}</p>
      <div v-else-if="displayed.length" class="member-list source-scroll" :inert="busy || loading">
        <div v-for="member in displayed" :key="profileKey(member)" class="member-row">
          <label v-if="schedule" class="member-info toggle">
            <img class="item-icon" :src="classIcon(member.className)" alt="" width="40" height="40">
            <span class="min-w-0">
              <strong class="block" :style="{ color: classColors[member.className] }">{{ member.name }}</strong>
              <span class="block muted">{{ member.realm }} · {{ member.className }}</span>
            </span>
            <input type="checkbox" :aria-label="fullName(member)" :checked="selected.has(profileKey(member))" @change="toggle(member)">
          </label>
          <button v-else type="button" class="member-info" :disabled="inUse(member)"
            :aria-label="(picking ? 'Choose ' : 'Edit ') + fullName(member)"
            :aria-pressed="picking ? current && profileKey(member) === profileKey(current) || false : undefined"
            @click="picking ? emit('select', member) : edit(member)">
            <img class="item-icon" :src="classIcon(member.className)" alt="" width="40" height="40">
            <span class="min-w-0">
              <strong class="block" :style="{ color: classColors[member.className] }">{{ member.name }}</strong>
              <span class="block muted">{{ member.realm }} · {{ member.className }}</span>
              <small v-if="inUse(member)">Already in this plan</small>
            </span>
            <BaseIcon v-if="picking && !inUse(member)" name="right" />
          </button>
          <div v-if="!picking && !schedule" class="plan-tools flex">
            <button type="button" :aria-label="'Edit character ' + fullName(member)" title="Edit character" @click="edit(member)"><BaseIcon name="edit" /></button>
            <button type="button" :aria-label="'Remove ' + fullName(member)" title="Remove from roster"
              @click="target = member; mode = 'remove'"><BaseIcon name="trash" /></button>
          </div>
        </div>
      </div>
      <div v-if="review && review.length > 6" class="paging flex items-center justify-center gap-2">
        <button type="button" class="previous" aria-label="Previous selected page" :disabled="!reviewPage" @click="reviewPage--"></button>
        <span>Page {{ reviewPage + 1 }}</span>
        <button type="button" class="next" aria-label="Next selected page" :disabled="(reviewPage + 1) * 6 >= review.length" @click="reviewPage++"></button>
      </div>
      <div v-else-if="!review && (nextPage || pages.length)" class="paging flex items-center justify-center gap-2">
        <button type="button" class="previous" aria-label="Previous roster page" :disabled="!pages.length || loading"
          @click="load(pages.slice(0, -1))"></button>
        <span>Page {{ pages.length + 1 }}</span>
        <button type="button" class="next" aria-label="Next roster page" :disabled="!nextPage || loading"
          @click="nextPage && load([...pages, nextPage])"></button>
      </div>
      <button v-if="picking && current" class="clear-member" type="button" @click="emit('select')">Use a typed name instead</button>
      <p v-if="schedule" class="lineup-summary" role="status">{{ selectionSummary }}</p>
      <div v-if="schedule" class="member-actions">
        <button type="button" class="game-button" @click="emit('cancel')">Cancel</button>
        <button type="button" class="game-button" :disabled="loading || !selected.size || selected.size > maxCount"
          @click="emit('apply', Array.from(selected.values(), copyProfile))">Use selected</button>
      </div>
      <div v-else class="member-actions">
        <button type="button" class="game-button" :aria-label="picking ? 'Cancel roster selection' : 'Back to My plans'"
          @click="emit('cancel')">{{ picking ? 'Cancel' : 'My plans' }}</button>
        <button type="button" class="game-button" @click="edit()">Add character</button>
      </div>
    </template>
    <form v-else class="roster-editor" @submit.prevent="submit">
      <template v-if="mode === 'form'">
        <h3>{{ target ? 'Edit character' : 'Add character' }}</h3>
        <label><span class="field-label block">Character name</span>
          <input ref="nameField" class="inset w-full" autocomplete="off" v-model="name" required>
        </label>
        <label><span class="field-label block">Realm</span>
          <input class="inset w-full" autocomplete="off" v-model="realm" required>
        </label>
        <div>
          <span class="field-label block">Class</span>
          <ItemFilter id="roster-class" label="Class" placeholder="Choose class" :options="classOptions" v-model="className" class-icons />
        </div>
        <p v-if="target" class="muted">Saved plans keep their current details until you select the updated character.</p>
      </template>
      <p v-else>Remove <strong>{{ target && fullName(target) }}</strong> from the roster? Your plans and kill history will keep their saved details.</p>
      <div class="member-actions">
        <button type="button" class="game-button" :disabled="busy" @click="cancelEdit">Cancel</button>
        <button type="submit" class="game-button" :disabled="busy || (mode === 'form' && (!name.trim() || !realm.trim() || !className))">
          {{ mode === 'remove' ? 'Remove' : picking || schedule ? 'Save and select' : 'Save character' }}
        </button>
      </div>
    </form>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
  </div>
</template>
