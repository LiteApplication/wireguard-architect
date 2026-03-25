<script setup lang="ts">
import { ref } from 'vue'

const emit = defineEmits<{
  (event: 'fully-connect'): void
  (event: 'minimal-connect'): void
  (event: 'clear-links'): void
  (event: 'apply-preset', preset: 'client-server' | 'internet-hub' | 'multi-subnet'): void
}>()

const menuRef = ref<HTMLDetailsElement | null>(null)

function emitAndClose(action: () => void): void {
  action()
  if (menuRef.value) {
    menuRef.value.removeAttribute('open')
  }
}

function applyPreset(preset: 'client-server' | 'internet-hub' | 'multi-subnet'): void {
  emit('apply-preset', preset)
  if (menuRef.value) {
    menuRef.value.removeAttribute('open')
  }
}
</script>

<template>
  <details ref="menuRef" class="relative">
    <summary
      class="inline-flex cursor-pointer list-none items-center gap-2 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700">
      Graph
    </summary>

    <div
      class="absolute left-0 top-[calc(100%+0.35rem)] z-40 min-w-80 rounded-md border border-slate-200 bg-white p-1.5 shadow-lg">
      <button type="button"
        class="block w-full rounded px-2 py-1.5 text-left text-xs text-slate-700 transition hover:bg-slate-100"
        @click="emitAndClose(() => emit('fully-connect'))">
        Fully Connect
      </button>
      <button type="button"
        class="mt-1 block w-full rounded px-2 py-1.5 text-left text-xs text-slate-700 transition hover:bg-slate-100"
        @click="emitAndClose(() => emit('minimal-connect'))">
        Minimal Connect (low hops)
      </button>
      <button type="button"
        class="mt-1 block w-full rounded px-2 py-1.5 text-left text-xs text-slate-700 transition hover:bg-slate-100"
        @click="emitAndClose(() => emit('clear-links'))">
        Clear Links
      </button>
      <div class="my-1 border-t border-slate-100"></div>
      <p class="px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-slate-400">Presets</p>
      <button type="button"
        class="block w-full rounded px-2 py-1.5 text-left text-xs text-slate-700 transition hover:bg-slate-100"
        @click="applyPreset('client-server')">
        Tunnel to private network
      </button>
      <button type="button"
        class="mt-1 block w-full rounded px-2 py-1.5 text-left text-xs text-slate-700 transition hover:bg-slate-100"
        @click="applyPreset('internet-hub')">
        3 Clients with access to server's IP
      </button>
      <button type="button"
        class="mt-1 block w-full rounded px-2 py-1.5 text-left text-xs text-slate-700 transition hover:bg-slate-100"
        @click="applyPreset('multi-subnet')">
        3 Servers with 3 Shared Subnets
      </button>
    </div>
  </details>
</template>
