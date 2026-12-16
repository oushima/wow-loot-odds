<script setup lang="ts" vapor>
import { computed, onMounted, ref, watch } from 'vue'
import BaseIcon from './BaseIcon.vue'
import { editions, fallbackIcon, groups, imageUrl, itemKey, pageSize, parseLink, versions, type Edition, type Item, type SearchResult } from './catalog'
import { count } from './odds'
import { requestPage } from './library'

const props = defineProps<{ selected: Item }>()
const emit = defineEmits<{ choose: [item: Item] }>()
const term = ref('')
const input = ref<HTMLInputElement>()
const edition = ref<Edition>(props.selected.edition)
const group = ref('')
const types = computed(() => Object.entries(groups).filter(([id]) => versions[edition.value].groups.includes(id)))
const page = ref(0)
const state = ref<'waiting' | 'ready' | 'failed'>('waiting')
const result = ref<SearchResult>({ total: 0, items: [] })
const pages = computed(() => Math.ceil(result.value.total / pageSize))
const list = ref<HTMLElement>()

function search() {
  state.value = 'waiting'
  requestPage({ edition: edition.value, group: group.value, term: term.value, page: page.value }, response => {
    if (!response) {
      state.value = 'failed'
      return
    }
    result.value = response
    state.value = 'ready'
    list.value?.scrollTo(0, 0)
  })
}

watch(edition, () => {
  if (!versions[edition.value].groups.includes(group.value)) group.value = ''
}, { flush: 'sync' })
watch([edition, group, term], () => { page.value = 0 }, { flush: 'sync' })
watch([edition, group, term, page], search)
onMounted(() => {
  search()
  input.value?.focus({ preventScroll: true })
})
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
function first() {
  if (state.value === 'ready' && result.value.items.length) emit('choose', result.value.items[0])
}
</script>

<template>
  <div class="picker">
    <div class="filters">
      <div>
        <select aria-label="Game version" v-model="edition">
          <option v-for="(label, key) in editions" :key="key" :value="key">{{ label }}</option>
        </select>
        <BaseIcon name="down" />
      </div>
      <div>
        <select aria-label="Item type" v-model="group">
          <option value="">All items</option>
          <option v-for="[key, label] in types" :key="key" :value="key">{{ label }}</option>
        </select>
        <BaseIcon name="down" />
      </div>
    </div>
    <input ref="input" type="search" class="find inset" :value="term" placeholder="Item name, ID or Wowhead link"
      aria-label="Search items" maxlength="256" autocomplete="off" spellcheck="false" autofocus
      @input="update" @keydown.enter.prevent="first">
    <div class="search-status" aria-live="polite">
      <span v-if="state === 'waiting'">Searching {{ editions[edition] }}</span>
      <span v-else-if="state === 'failed'">Could not load items.</span>
      <span v-else>{{ count(result.total) }} {{ result.total === 1 ? 'item' : 'items' }}</span>
      <span>Build {{ versions[edition].build }}</span>
    </div>
    <div class="choices" ref="list" :aria-busy="state === 'waiting'">
      <template v-if="state === 'ready'">
        <button v-for="item in result.items" :key="itemKey(item)" class="item flex items-center text-left w-full"
          :aria-pressed="itemKey(selected) === itemKey(item)" @click="emit('choose', item)">
          <img class="item-icon" :src="imageUrl(item)" width="38" height="38" alt="" referrerpolicy="no-referrer"
            @error="fallbackIcon">
          <span class="min-w-0 flex-1">
            <strong :class="'quality-' + item.quality">{{ item.name }}</strong>
            <span class="block muted">{{ groups[item.group] || 'Item' }}</span>
          </span>
          <span class="muted item-number">#{{ item.id }}</span>
        </button>
        <p v-if="result.total === 0" class="empty">No matches. Try another spelling, item type or game version.</p>
      </template>
      <button v-else-if="state === 'failed'" class="game-button" @click="search">Try again</button>
    </div>
    <div class="paging flex items-center justify-between">
      <button class="game-button" @click="emit('choose', { id: 'custom', name: 'Custom item', quality: 1, group: '', icon: '', edition: 'retail' })">Custom item</button>
      <div class="flex items-center gap-2" v-if="pages > 1">
        <button class="previous" aria-label="Previous items" :disabled="page === 0 || state !== 'ready'" @click="page--"></button>
        <span>{{ count(page + 1) }} / {{ count(pages) }}</span>
        <button class="next" aria-label="Next items" :disabled="page + 1 === pages || state !== 'ready'" @click="page++"></button>
      </div>
    </div>
  </div>
</template>
