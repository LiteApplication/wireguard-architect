<script setup lang="ts">
import { ref } from 'vue'
import type { SavedSchema } from '../types/network'

const props = defineProps<{
  open: boolean
  schemas: SavedSchema[]
}>()

const emit = defineEmits<{
  (event: 'close'): void
  (event: 'save-schema', payload: { name: string; encrypt: boolean }): void
  (event: 'load-schema', payload: SavedSchema): void
  (event: 'delete-schema', payload: SavedSchema): void
}>()

const newName = ref('')
const encrypt = ref(false)

function saveCurrent(): void {
  const name = newName.value.trim()
  if (!name) {
    return
  }

  emit('save-schema', { name, encrypt: encrypt.value })
  newName.value = ''
  encrypt.value = false
}
</script>

<template>
  <div v-if="open" class="absolute inset-0 z-40 flex items-center justify-center bg-slate-900/40 p-4 pointer-events-auto">
    <div class="w-full max-w-2xl rounded-xl border border-slate-200 bg-white p-5 shadow-2xl">
      <div class="flex items-center justify-between">
        <h3 class="text-sm font-bold uppercase tracking-wider text-slate-800">Schema Library</h3>
        <button type="button" class="text-slate-400 hover:text-slate-600" @click="$emit('close')">x</button>
      </div>

      <div class="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3">
        <p class="text-xs font-semibold text-slate-700">Save current canvas</p>
        <div class="mt-2 flex flex-wrap items-center gap-2">
          <input
            v-model="newName"
            type="text"
            placeholder="Schema name"
            class="min-w-56 flex-1 rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-500"
          />
          <label class="inline-flex items-center gap-2 text-xs text-slate-600">
            <input v-model="encrypt" type="checkbox" class="rounded border-slate-300" />
            Encrypt
          </label>
          <button
            type="button"
            class="rounded-md bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            @click="saveCurrent"
          >
            Save
          </button>
        </div>
      </div>

      <div class="mt-4 max-h-72 overflow-y-auto rounded-lg border border-slate-200">
        <table class="min-w-full text-left text-xs">
          <thead class="bg-slate-50 text-slate-500">
            <tr>
              <th class="px-3 py-2 font-semibold">Name</th>
              <th class="px-3 py-2 font-semibold">Saved At</th>
              <th class="px-3 py-2 font-semibold">Security</th>
              <th class="px-3 py-2 font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="schema in schemas" :key="schema.id" class="border-t border-slate-100">
              <td class="px-3 py-2 text-slate-800">{{ schema.name }}</td>
              <td class="px-3 py-2 text-slate-500">{{ new Date(schema.savedAt).toLocaleString() }}</td>
              <td class="px-3 py-2">
                <span
                  class="rounded px-2 py-0.5"
                  :class="schema.encrypted ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600'"
                >
                  {{ schema.encrypted ? 'Encrypted' : 'Plain' }}
                </span>
              </td>
              <td class="px-3 py-2">
                <div class="flex gap-2">
                  <button
                    type="button"
                    class="rounded bg-slate-100 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-200"
                    @click="$emit('load-schema', schema)"
                  >
                    Load
                  </button>
                  <button
                    type="button"
                    class="rounded bg-red-50 px-2 py-1 text-[11px] font-semibold text-red-600 hover:bg-red-100"
                    @click="$emit('delete-schema', schema)"
                  >
                    Delete
                  </button>
                </div>
              </td>
            </tr>
            <tr v-if="schemas.length === 0">
              <td colspan="4" class="px-3 py-8 text-center text-xs text-slate-500">No saved schemas yet.</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </div>
</template>
