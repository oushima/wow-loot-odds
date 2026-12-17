<script setup lang="ts" vapor>
import { computed, onMounted, ref, shallowRef } from 'vue'
import { fallbackIcon, imageUrl } from './catalog'
import { trackedDrop } from './acquisition'
import { units } from './odds'
import { attemptInput, defaults, matchesRecipient } from './obtained'
import { PlanError, readForDrop, setObtained, storageError, type LoadedPlan, type SavedPlan } from './plans'
import { sourceLabel } from './sources'
import { weeklyRows } from './weekly'
import ItemFilter from './ItemFilter.vue'
import CharacterRoster from './CharacterRoster.vue'
import { classColors, copyProfile, fullName, profileKey, type Profile } from './roster'
import BaseIcon from './BaseIcon.vue'

const props = defineProps<{ saved: SavedPlan }>()
const emit = defineEmits<{ completed: [saved: SavedPlan], cancel: [], busy: [value: boolean] }>()
const plan = shallowRef<LoadedPlan>()
const slot = ref('')
const key = ref('')
const character = ref('')
const picking = ref(false)
const member = shallowRef<Profile>()
const editName = ref(false)
const boss = ref('')
const attempts = ref('')
const logged = ref(0)
const already = ref(false)
const busy = ref(false)
const error = ref('')
const rows = computed(() => plan.value ? weeklyRows(plan.value) : [])
const selected = computed(() => rows.value.find(row => row.key === key.value))
const sources = computed<[string, string][]>(() => rows.value.map(row =>
  [row.key, row.source ? row.source.boss + ' · ' + sourceLabel(row.source) : 'Custom run']))
const suggestName = (n: number) => plan.value?.saved.weekly?.names[n] || 'Character ' + n
const roster = computed<[string, string][]>(() => {
  const size = plan.value?.schedule.characters ?? 0
  // Larger plans can address any slot directly without rendering a huge menu.
  if (size > 100) return []
  return Array.from({ length: size }, (_, i) => [String(i + 1), suggestName(i + 1)])
})
const slotNumber = computed(() => attemptInput(slot.value))
const validSlot = computed(() => slotNumber.value && slotNumber.value <= (plan.value?.schedule.characters ?? 0))
const knownBoss = computed(() => selected.value?.source?.boss && selected.value.source.boss !== 'Boss not listed')
const tracked = computed(() => logged.value + (already.value ? 0 : 1))
const allowed = computed(() => validSlot.value && character.value.trim() && boss.value.trim()
  && selected.value && attemptInput(attempts.value))

function loggedChoice(value: boolean) {
  const auto = attempts.value === String(tracked.value) || !attempts.value
  already.value = value
  if (auto) attempts.value = String(tracked.value)
}

function suggestLogged() {
  const previous = plan.value?.saved.log?.latest?.entries
  loggedChoice(!!previous?.some(row => row.key === key.value && matchesRecipient(row, slotNumber.value, member.value)))
}

function chooseCharacter(value: string) {
  slot.value = value
  editName.value = false
  member.value = plan.value?.saved.weekly?.profiles?.[Number(value)]
  character.value = validSlot.value ? suggestName(Number(slot.value)) : ''
  suggestLogged()
}

function chooseMember(profile?: Profile) {
  picking.value = false
  member.value = profile
  editName.value = !profile
  if (!profile) {
    character.value = ''
    return
  }
  const slots = plan.value?.saved.weekly?.profiles ?? {}
  const assigned = Object.keys(slots).find(i => profileKey(slots[i]) === profileKey(profile))
  if (assigned) slot.value = assigned
  character.value = fullName(profile)
  suggestLogged()
}

function chooseBoss(value: string) {
  key.value = value
  boss.value = knownBoss.value ? selected.value!.source!.boss : ''
  suggestLogged()
}

onMounted(async () => {
  try {
    const current = await readForDrop(props.saved)
    plan.value = current
    const initial = defaults(current)
    logged.value = initial.logged
    chooseCharacter(String(initial.slot))
    chooseBoss(initial.key)
    const drop = current.saved.obtained
    if (drop) {
      member.value = drop.profile
      character.value = drop.character
      boss.value = drop.boss
      already.value = drop.alreadyLogged
      attempts.value = String(drop.attempts)
    }
  } catch (reason) { error.value = reason instanceof PlanError ? reason.message : storageError }
})

async function submit() {
  if (!plan.value || !selected.value || !allowed.value || busy.value) return
  const { saved } = plan.value
  busy.value = true
  emit('busy', true)
  error.value = ''
  try {
    const result = await setObtained(saved, {
      slot: Number(slot.value), character: character.value.trim(), key: key.value, boss: boss.value.trim(),
      ...(member.value && character.value.trim() === fullName(member.value) && { profile: copyProfile(member.value) }),
      detail: selected.value.source ? sourceLabel(selected.value.source) : saved.item.name,
      alreadyLogged: already.value, attempts: Number(attempts.value), at: saved.obtained?.at ?? Date.now(),
    })
    emit('completed', result)
  } catch (reason) {
    error.value = reason instanceof PlanError ? reason.message : storageError
  } finally { busy.value = false; emit('busy', false) }
}
</script>

<template>
  <CharacterRoster v-if="picking" picking :current="member"
    :suggestion="member || /^Character [0-9]+$/.test(character) ? '' : character"
    @select="chooseMember" @cancel="picking = false" @busy="emit('busy', $event)" />
  <form v-else class="drop-form" @submit.prevent="submit">
    <div class="weekly-heading flex items-center gap-3">
      <img :src="imageUrl(saved.item)" class="item-icon" alt="" width="42" height="42" referrerpolicy="no-referrer" @error="fallbackIcon">
      <div class="min-w-0">
        <h3>{{ saved.item.name }}</h3>
        <span class="muted" v-if="saved.item.name !== saved.name">{{ saved.name }}</span>
        <span class="muted block" v-if="trackedDrop(saved.item)">{{ trackedDrop(saved.item) }}</span>
      </div>
    </div>
    <template v-if="plan">
      <div>
        <div class="field-label flex items-center justify-between">
          Character
          <button type="button" class="roster-link" @click="picking = true"><BaseIcon name="roster" />Choose from roster</button>
        </div>
        <div v-if="plan.schedule.characters > 1 && roster.length && !editName" class="drop-character">
          <ItemFilter id="drop-characters" label="Character" :options="roster" :model-value="slot"
            :selected-label="character" @update:model-value="chooseCharacter" />
          <button type="button" aria-label="Enter character name" title="Enter character name"
            @click="editName = true"><BaseIcon name="edit" /></button>
        </div>
        <div v-else class="drop-character">
          <input v-if="!roster.length" class="inset slot-field" aria-label="Character number" inputmode="numeric" :value="slot"
            :aria-invalid="!validSlot" @input="chooseCharacter(($event.target as HTMLInputElement).value)">
          <input class="inset w-full" v-model="character" aria-label="Character name" autocomplete="off" @input="member = undefined" @focus="($event.target as HTMLInputElement).select()" required>
          <button v-if="editName" type="button" aria-label="Choose plan character" title="Choose plan character"
            @click="editName = false"><BaseIcon name="down" /></button>
        </div>
        <p v-if="member" :style="{ color: classColors[member.className] }">{{ member.realm }} · {{ member.className }}</p>
      </div>
      <p v-if="!validSlot" class="error" role="alert">Choose a character from 1 to {{ plan.schedule.characters }}.</p>
      <div>
        <span class="field-label block">Dropped by</span>
        <ItemFilter v-if="sources.length > 1" id="drop-sources" label="Dropped by" :options="sources"
          :model-value="key" :selected-label="selected?.source?.boss" @update:model-value="chooseBoss" />
        <strong v-else-if="knownBoss">{{ boss }}</strong>
        <input v-if="!knownBoss" v-model="boss" aria-label="Boss or source" class="inset w-full" placeholder="Boss or source" required>
        <p v-if="selected?.source" class="muted">{{ sourceLabel(selected.source) }}</p>
      </div>
      <div>
        <label for="winning-attempt" class="field-label block">Total attempts including this drop</label>
        <input id="winning-attempt" class="inset w-full" inputmode="numeric" autocomplete="off" v-model="attempts"
          :aria-invalid="!attemptInput(attempts)" required>
        <p v-if="!attemptInput(attempts)" class="error" role="alert">Enter a positive whole number.</p>
        <label v-if="logged" class="toggle flex items-center">
          <input type="checkbox" :checked="already" @change="loggedChoice(($event.target as HTMLInputElement).checked)">
          Winning kill already logged
        </label>
        <p class="muted">{{ units(logged, 'attempt') }} in your checklist history. {{ already ? 'The winning kill is included.' : 'The winning kill adds one attempt.' }}</p>
        <p v-if="attemptInput(attempts) && Number(attempts) !== tracked" class="muted">Your total will be saved. Cumulative odds cover only the {{ units(tracked, 'recorded attempt') }}.</p>
      </div>
    </template>
    <p v-if="error" role="alert" class="error">{{ error }}</p>
    <div class="drop-buttons flex gap-2 justify-end">
      <button class="game-button" type="button" :disabled="busy" @click="emit('cancel')">Cancel</button>
      <button class="game-button" type="submit" :disabled="busy || !allowed">{{ saved.obtained ? 'Save changes' : 'Move to Completed' }}</button>
    </div>
  </form>
</template>
