<script setup lang="ts" vapor>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import ItemFilter from './ItemFilter.vue'
import { editions, fallbackIcon, groups, imageUrl, itemKey, pageSize, parseLink, versions, type Edition, type Item } from './catalog'
import { checkRates, itemChoice, type ItemChoice } from './rateCheck'
import type { Source } from './sources'
import { count } from './odds'
import { requestPage } from './library'

const props = defineProps<{ selected: Item }>()
const emit = defineEmits<{ choose: [item: Item, sources: Source[]] }>()
const term = ref('')
const input = ref<HTMLInputElement>()
const edition = ref<Edition>(props.selected.edition)
const group = ref('')
const games = Object.entries(editions)
const types = computed<[string, string][]>(() => [
  ['', 'All items'],
  ...Object.entries(groups).filter(([id]) => versions[edition.value].groups.includes(id)),
])
const page = ref(0)
const state = ref<'waiting' | 'ready' | 'failed'>('waiting')
const total = ref(0)
const rows = ref<ItemChoice[]>([])
const pages = computed(() => Math.ceil(total.value / pageSize))
const failed = computed(() => rows.value.some(row => row.state === 'failed'))
const list = ref<HTMLElement>()
let checks: AbortController | undefined
let timer: ReturnType<typeof setTimeout> | undefined

function stopChecks() {
  clearTimeout(timer)
  checks?.abort()
}

function search() {
  stopChecks()
  const controller = new AbortController()
  checks = controller
  state.value = 'waiting'
  requestPage({ edition: edition.value, group: group.value, term: term.value, page: page.value }, response => {
    if (controller.signal.aborted) return
    if (!response) {
      state.value = 'failed'
      return
    }
    total.value = response.total
    rows.value = response.items.map(itemChoice)
    state.value = 'ready'
    list.value?.scrollTo(0, 0)
    if (rows.value.some(row => row.state === 'checking')) {
      timer = setTimeout(() => checkRates(rows.value, controller.signal), 250)
    }
  })
}

watch(edition, () => {
  if (!versions[edition.value].groups.includes(group.value)) group.value = ''
}, { flush: 'sync' })
watch([edition, group, term], () => { page.value = 0 }, { flush: 'sync' })
watch([edition, group, term, page], search)
onMounted(() => {
  list.value?.closest('dialog')?.addEventListener('close', stopChecks, { once: true })
  search()
  input.value?.focus({ preventScroll: true })
})
onBeforeUnmount(stopChecks)
function update(event: Event) {
  const value = (event.target as HTMLInputElement).value
  const pasted = parseLink(value)
  if (pasted) {
    group.value = ''
    edition.value = pasted.edition
    term.value = pasted.id
    if (input.value) input.value.value = pasted.id
  } else term.value = value
}
function choose(row?: ItemChoice) {
  // KEEP: Enter used to accept the first result even if the button was
  // disabled. Both paths use the same check. See verifyCatalog in browser.mjs.
  if (state.value === 'ready' && row?.state === 'ready') emit('choose', row.item, row.sources)
}
</script>

<template>
  <div class="picker">
    <div class="filters">
      <ItemFilter id="game-versions" label="Game version" :model-value="edition" :options="games"
        @update:model-value="edition = $event as Edition" />
      <ItemFilter id="item-types" label="Item type" v-model="group" :options="types" />
    </div>
    <input ref="input" type="search" class="find inset" :value="term" placeholder="Item name, ID or Wowhead link"
      aria-label="Search items" maxlength="256" autocomplete="off" spellcheck="false" autofocus
      @input="update" @keydown.enter.prevent="choose(rows[0])">
    <div class="search-status" aria-live="polite">
      <span v-if="state === 'waiting'">Searching {{ editions[edition] }}</span>
      <span v-else-if="state === 'failed'">Could not load items.</span>
      <span v-else>{{ count(total) }} {{ total === 1 ? 'item' : 'items' }}</span>
      <button v-if="state === 'ready' && failed" type="button" class="retry-rates" @click="search">Retry rate check</button>
      <span v-else>Build {{ versions[edition].build }}</span>
    </div>
    <div class="choices" ref="list" :aria-busy="state === 'waiting'" :inert="state === 'waiting'">
      <template v-if="state !== 'failed'">
        <button v-for="row in rows" :key="itemKey(row.item)" class="item flex items-center text-left w-full"
          :disabled="row.state !== 'ready' || state !== 'ready'" :aria-busy="row.state === 'checking'"
          :aria-pressed="itemKey(selected) === itemKey(row.item)" @click="choose(row)">
          <img class="item-icon" :src="imageUrl(row.item)" width="38" height="38" alt="" referrerpolicy="no-referrer"
            @error="fallbackIcon">
          <span class="min-w-0 flex-1">
            <strong :class="'quality-' + row.item.quality">{{ row.item.name }}</strong>
            <span class="block muted">{{ groups[row.item.group] || 'Item' }}<span v-if="row.state !== 'ready'" class="rate-status">
              · {{ row.state === 'checking' ? 'Checking rate' : row.state === 'failed' ? 'Rate check failed' : 'No drop rate available' }}</span></span>
          </span>
          <span class="muted item-number">#{{ row.item.id }}</span>
        </button>
        <p v-if="state === 'ready' && total === 0" class="empty">No matches. Try another spelling, item type or game version.</p>
      </template>
      <button v-else-if="state === 'failed'" class="game-button" @click="search">Try again</button>
    </div>
    <div class="paging flex items-center justify-between">
      <button class="game-button" @click="emit('choose', { id: 'custom', name: 'Custom item', quality: 1, group: '', icon: '', edition: 'retail' }, [])">Custom item</button>
      <div class="flex items-center gap-2" v-if="pages > 1">
        <button class="previous" aria-label="Previous items" :disabled="page === 0 || state !== 'ready'" @click="page--"></button>
        <span>{{ count(page + 1) }} / {{ count(pages) }}</span>
        <button class="next" aria-label="Next items" :disabled="page + 1 === pages || state !== 'ready'" @click="page++"></button>
      </div>
    </div>
  </div>
</template>
