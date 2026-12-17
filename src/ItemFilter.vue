<script setup lang="ts" vapor>
import { computed, nextTick, onBeforeUnmount, ref } from 'vue'
import BaseIcon from './BaseIcon.vue'
import { classColors, classIcon, type ClassName } from './roster'

const props = defineProps<{
  id: string
  label: string
  options: [string, string][]
  modelValue: string
  placeholder?: string
  selectedLabel?: string
  classIcons?: boolean
}>()
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()
const root = ref<HTMLElement>()
const trigger = ref<HTMLButtonElement>()
const list = ref<HTMLElement>()
const open = ref(false)
const active = ref(0)
const selected = computed(() => Math.max(0, props.options.findIndex(([key]) => key === props.modelValue)))
const optionId = (index: number) => props.id + '-option-' + index
let prefix = ''
let lastKey = 0

function point(index: number) {
  active.value = Math.max(0, Math.min(props.options.length - 1, index))
  nextTick(() => {
    const menu = list.value
    const option = menu?.children[active.value] as HTMLElement | undefined
    if (!menu || !option || !open.value) return
    const bottom = option.offsetTop + option.offsetHeight
    if (option.offsetTop < menu.scrollTop) menu.scrollTop = option.offsetTop
    else if (bottom > menu.scrollTop + menu.clientHeight) menu.scrollTop = bottom - menu.clientHeight
  })
}

function outside(event: Event) {
  if (!root.value?.contains(event.target as Node)) close()
}

function show() {
  trigger.value?.focus({ preventScroll: true })
  open.value = true
  point(selected.value)
  document.addEventListener('pointerdown', outside, true)
  document.addEventListener('focusin', outside, true)
}

function close() {
  open.value = false
  prefix = ''
  document.removeEventListener('pointerdown', outside, true)
  document.removeEventListener('focusin', outside, true)
}

onBeforeUnmount(close)

function pick(index: number) {
  emit('update:modelValue', props.options[index][0])
  close()
  trigger.value?.focus({ preventScroll: true })
}

function keydown(event: KeyboardEvent) {
  if (event.ctrlKey || event.metaKey || event.isComposing) return
  const key = event.key
  if (key === 'Tab') {
    if (open.value) pick(active.value)
    return
  }
  if (key === 'Escape') {
    if (!open.value) return
    event.preventDefault()
    event.stopPropagation()
    close()
    return
  }
  if (key === 'Enter' || key === ' ') {
    event.preventDefault()
    if (event.repeat) return
    if (open.value) pick(active.value)
    else show()
    return
  }
  const last = props.options.length - 1
  const keys: Record<string, number> = {
    ArrowDown: active.value + 1, ArrowUp: active.value - 1, Home: 0, End: last,
    PageUp: active.value - 5, PageDown: active.value + 5,
  }
  if (Object.hasOwn(keys, key)) {
    event.preventDefault()
    const wasOpen = open.value
    if (!wasOpen) show()
    if (wasOpen || key === 'Home' || key === 'End') point(keys[key])
    return
  }
  if (key.length !== 1 || event.altKey) return
  event.preventDefault()
  if (!open.value) show()
  if (event.timeStamp - lastKey > 600) prefix = ''
  lastKey = event.timeStamp
  prefix += key.toLowerCase()
  const match = props.options.findIndex(([, name]) => name.toLowerCase().startsWith(prefix))
  if (match >= 0) point(match)
}
</script>

<template>
  <div ref="root" class="filter-field">
    <button ref="trigger" class="filter-trigger" type="button" role="combobox"
      :aria-label="label" :aria-expanded="open" :aria-controls="id"
      :aria-activedescendant="open ? optionId(active) : undefined"
      @click="open ? close() : show()" @keydown="keydown">
      <span :style="classIcons && modelValue ? { color: classColors[modelValue as ClassName] } : undefined">
        <img v-if="classIcons && modelValue" :src="classIcon(modelValue as ClassName)" width="24" height="24" alt="">
        {{ selectedLabel || (!modelValue && placeholder ? placeholder : options[selected][1]) }}
      </span>
      <BaseIcon name="down" />
    </button>
    <div ref="list" :id="id" class="filter-menu" role="listbox" :aria-label="label"
      :aria-hidden="!open" :inert="!open">
      <div v-for="([value, name], index) in options" :key="value" :id="optionId(index)"
        role="option" :aria-selected="value === modelValue" :class="{ highlighted: active === index }"
        :style="classIcons ? { color: classColors[value as ClassName] } : undefined"
        @mousedown.prevent @click="pick(index)">
        <img v-if="classIcons" :src="classIcon(value as ClassName)" width="26" height="26" alt="">
        {{ name }}
      </div>
    </div>
  </div>
</template>
