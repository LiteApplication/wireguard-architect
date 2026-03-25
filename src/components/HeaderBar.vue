<script setup lang="ts">
import GraphActionsMenu from './GraphActionsMenu.vue'
import WorkspaceActionsMenu from './WorkspaceActionsMenu.vue'
</script>

<template>
  <header class="z-30 flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3 shadow-sm md:px-6">
    <div class="flex items-center gap-3 md:gap-4">
      <div>
        <h1 class="text-base font-bold text-slate-900 md:text-lg">WireGuard Network Architect</h1>
        <p class="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-500">Multi-Hop Routing & Topology Designer</p>
      </div>
      <div class="hidden h-8 w-px bg-slate-200 md:block"></div>
      <div class="flex gap-2">
        <button
          type="button"
          class="inline-flex items-center gap-2 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-blue-700"
          @click="$emit('add-node')"
        >
          <span class="text-sm leading-none">+</span>
          Add Node
        </button>
        <GraphActionsMenu
          @fully-connect="$emit('fully-connect')"
          @minimal-connect="$emit('minimal-connect')"
          @clear-links="$emit('clear-links')"
          @apply-preset="$emit('apply-preset', $event)"
        />
        <WorkspaceActionsMenu
          @import-data="$emit('import-data')"
          @export-data="$emit('export-data')"
          @open-schema-library="$emit('open-schema-library')"
          @reset-data="$emit('reset-data')"
        />
        <button
          type="button"
          class="inline-flex items-center gap-2 rounded-md bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-200"
          @click="$emit('toggle-global')"
        >
          Network Settings
        </button>
      </div>
    </div>
  </header>
</template>
