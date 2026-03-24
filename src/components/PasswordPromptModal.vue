<script setup lang="ts">
import { computed, ref, watch } from 'vue'

const props = defineProps<{
  open: boolean
  title: string
  description?: string
  confirmLabel?: string
  requireConfirmation?: boolean
  minLength?: number
}>()

const emit = defineEmits<{
  (event: 'close'): void
  (event: 'submit', payload: string): void
}>()

const password = ref('')
const confirmation = ref('')

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      password.value = ''
      confirmation.value = ''
    }
  },
)

const errorText = computed(() => {
  if (!props.open) {
    return ''
  }

  const minLength = props.minLength || 0
  if (minLength > 0 && password.value.length < minLength) {
    return `Password must be at least ${minLength} characters.`
  }

  if (props.requireConfirmation && password.value !== confirmation.value) {
    return 'Passwords do not match.'
  }

  return ''
})

function submit(): void {
  if (errorText.value) {
    return
  }
  emit('submit', password.value)
}
</script>

<template>
  <div v-if="open" class="absolute inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 pointer-events-auto">
    <div class="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-2xl">
      <h3 class="text-sm font-bold text-slate-900">{{ title }}</h3>
      <p v-if="description" class="mt-1 text-xs text-slate-500">{{ description }}</p>

      <div class="mt-4 space-y-3">
        <div>
          <label class="mb-1 block text-[10px] font-bold uppercase tracking-wide text-slate-500">Password</label>
          <input
            v-model="password"
            type="password"
            class="w-full rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-500"
            autocomplete="new-password"
          />
        </div>

        <div v-if="requireConfirmation">
          <label class="mb-1 block text-[10px] font-bold uppercase tracking-wide text-slate-500">Confirm Password</label>
          <input
            v-model="confirmation"
            type="password"
            class="w-full rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-500"
            autocomplete="new-password"
          />
        </div>

        <p v-if="errorText" class="text-xs text-red-600">{{ errorText }}</p>
      </div>

      <div class="mt-5 flex justify-end gap-2">
        <button
          type="button"
          class="rounded-md border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
          @click="$emit('close')"
        >
          Cancel
        </button>
        <button
          type="button"
          class="rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          :disabled="Boolean(errorText)"
          @click="submit"
        >
          {{ confirmLabel || 'Confirm' }}
        </button>
      </div>
    </div>
  </div>
</template>
