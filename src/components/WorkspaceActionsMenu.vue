<script setup lang="ts">
import { ref } from 'vue'

const emit = defineEmits<{
  (event: 'export-data'): void
  (event: 'import-data'): void
  (event: 'open-schema-library'): void
  (event: 'reset-data'): void
}>()

const menuRef = ref<HTMLDetailsElement | null>(null)

function emitAndClose(action: () => void): void {
  action()
  if (menuRef.value) {
    menuRef.value.removeAttribute('open')
  }
}
</script>

<template>
  <details ref="menuRef" class="relative">
    <summary class="inline-flex cursor-pointer list-none items-center gap-2 rounded-md bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-slate-900">
      Actions
    </summary>

    <div class="absolute left-0 top-[calc(100%+0.35rem)] z-40 min-w-72 rounded-md border border-slate-200 bg-white p-1.5 shadow-lg">
      <button type="button" class="block w-full rounded px-2 py-1.5 text-left text-xs text-slate-700 transition hover:bg-slate-100" @click="emitAndClose(() => emit('import-data'))">
        Import File
      </button>
      <button type="button" class="mt-1 block w-full rounded px-2 py-1.5 text-left text-xs text-slate-700 transition hover:bg-slate-100" @click="emitAndClose(() => emit('export-data'))">
        Export Encrypted File
      </button>
      <button type="button" class="mt-1 block w-full rounded px-2 py-1.5 text-left text-xs text-slate-700 transition hover:bg-slate-100" @click="emitAndClose(() => emit('open-schema-library'))">
        Schema Library
      </button>
      <div class="my-1 border-t border-slate-100"></div>
      <button type="button" class="block w-full rounded px-2 py-1.5 text-left text-xs text-red-600 transition hover:bg-red-50" @click="emitAndClose(() => emit('reset-data'))">
        Reset Data
      </button>
    </div>
  </details>
</template>
