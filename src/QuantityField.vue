<script setup lang="ts" vapor>
import { computed } from 'vue'
import { maxCount, parseCount } from './odds'

defineProps<{ id: string, label: string }>()
const value = defineModel<string>({ required: true })
const number = computed(() => parseCount(value.value))

function step(delta: number) {
  value.value = String(Math.max(1, Math.min(maxCount, (number.value ?? 0) + delta)))
}
</script>

<template>
  <div class="quantity">
    <div class="field-label flex items-center">
      <label :for="id">{{ label }}</label>
      <slot />
    </div>
    <div class="inset stepper grid">
      <button type="button" class="minus" :aria-label="'Decrease ' + label.toLowerCase()"
        :disabled="number === 1" @click="step(-1)"></button>
      <input :id="id" inputmode="numeric" autocomplete="off" v-model="value"
        @keydown.up.prevent="step(1)" @keydown.down.prevent="step(-1)"
        :aria-invalid="!number" :aria-describedby="id + '-error'">
      <button type="button" class="plus" :aria-label="'Increase ' + label.toLowerCase()"
        :disabled="number === maxCount" @click="step(1)"></button>
    </div>
    <p :id="id + '-error'" v-show="!number" class="error" role="alert">Enter a whole number from 1 to 99,999.</p>
  </div>
</template>
