<script setup lang="ts">
import { ref } from 'vue'

const emit = defineEmits(['fully-connect', 'minimal-connect'])
const menuRef = ref<HTMLDetailsElement | null>(null)

function choose(mode: 'full' | 'minimal'): void {
  if (mode === 'full') {
    emit('fully-connect')
  } else {
    emit('minimal-connect')
  }

  if (menuRef.value) {
    menuRef.value.removeAttribute('open')
  }
}
</script>

<template>
  <details ref="menuRef" class="relative">
    <summary
      class="inline-flex cursor-pointer list-none items-center gap-2 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700"
    >
      Auto Link
    </summary>

    <div class="absolute left-0 top-[calc(100%+0.35rem)] z-40 min-w-72 rounded-md border border-slate-200 bg-white p-1.5 shadow-lg">
      <button
        type="button"
        class="block w-full rounded px-2 py-1.5 text-left text-xs text-slate-700 transition hover:bg-slate-100"
        @click="choose('full')"
      >
        <span class="block font-semibold text-slate-900">Fully Connect</span>
        <span class="block text-[11px] text-slate-500">Create all valid links where at least one node has an endpoint.</span>
      </button>

      <button
        type="button"
        class="mt-1 block w-full rounded px-2 py-1.5 text-left text-xs text-slate-700 transition hover:bg-slate-100"
        @click="choose('minimal')"
      >
        <span class="block font-semibold text-slate-900">Minimal Connect (low hops)</span>
        <span class="block text-[11px] text-slate-500">Create a sparse graph with low hops and low per-node degree while keeping reachability.</span>
      </button>
    </div>
  </details>
</template>
