<script setup lang="ts">
import type { GlobalSettings } from '../types/network'

defineProps<{
  open?: boolean;
  settings: GlobalSettings;
}>()

defineEmits<{
  (e: 'close'): void;
  (e: 'update', key: keyof GlobalSettings, value: string | number | boolean): void;
}>()
</script>

<template>
  <div
    v-if="open"
    class="w-80 overflow-y-auto border-l border-slate-200 bg-white shadow-xl"
  >
    <div class="p-6">
      <div class="mb-6 flex items-center justify-between">
        <h2 class="text-sm font-bold uppercase tracking-wider text-slate-800">Global Settings</h2>
        <button type="button" class="text-slate-400 hover:text-slate-600" @click="$emit('close')">x</button>
      </div>

      <div class="space-y-4">
        <div>
          <label class="mb-1 block text-[10px] font-bold uppercase text-slate-500">Tunnel Network Subnet</label>
          <input
            :value="settings.subnet"
            type="text"
            placeholder="10.0.0.0/24"
            class="w-full rounded border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-blue-500"
            @input="$emit('update', 'subnet', ($event.target as HTMLInputElement).value)"
          />
        </div>
        <div>
          <label class="mb-1 block text-[10px] font-bold uppercase text-slate-500">Global DNS</label>
          <input
            :value="settings.dns"
            type="text"
            placeholder="1.1.1.1"
            class="w-full rounded border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none"
            @input="$emit('update', 'dns', ($event.target as HTMLInputElement).value)"
          />
        </div>
        <div>
          <label class="mb-1 block text-[10px] font-bold uppercase text-slate-500">Default Keepalive</label>
          <input
            :value="settings.keepalive"
            type="number"
            class="w-full rounded border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none"
            @input="$emit('update', 'keepalive', ($event.target as HTMLInputElement).value)"
          />
        </div>
        <label class="flex cursor-pointer items-center gap-3 py-2 text-xs font-semibold text-slate-700">
          <input
            :checked="settings.usePsk"
            type="checkbox"
            class="h-4 w-4 rounded text-blue-600"
            @change="$emit('update', 'usePsk', ($event.target as HTMLInputElement).checked)"
          />
          Use Preshared Keys (PSK)
        </label>

        <label class="flex cursor-pointer items-center gap-3 py-2 text-xs font-semibold text-slate-700">
          <input
            :checked="settings.resolveDnsLookup"
            type="checkbox"
            class="h-4 w-4 rounded text-blue-600"
            @change="$emit('update', 'resolveDnsLookup', ($event.target as HTMLInputElement).checked)"
          />
          Resolve endpoint DNS to IP
        </label>

        <div class="pt-2">
          <p class="mb-2 text-[10px] font-bold uppercase tracking-wide text-slate-500">Copied Linux Command Options</p>
          <div class="space-y-1">
            <label class="flex cursor-pointer items-center gap-3 py-1 text-xs font-semibold text-slate-700">
              <input
                :checked="settings.commandRunWgQuick"
                type="checkbox"
                class="h-4 w-4 rounded text-blue-600"
                @change="$emit('update', 'commandRunWgQuick', ($event.target as HTMLInputElement).checked)"
              />
              Run wg-quick up wg0
            </label>
            <label class="flex cursor-pointer items-center gap-3 py-1 text-xs font-semibold text-slate-700">
              <input
                :checked="settings.commandEnableIpForwarding"
                type="checkbox"
                class="h-4 w-4 rounded text-blue-600"
                @change="$emit('update', 'commandEnableIpForwarding', ($event.target as HTMLInputElement).checked)"
              />
              Enable IP forwarding
            </label>
            <label class="flex cursor-pointer items-center gap-3 py-1 text-xs font-semibold text-slate-700">
              <input
                :checked="settings.commandAppendNftRules"
                type="checkbox"
                class="h-4 w-4 rounded text-blue-600"
                @change="$emit('update', 'commandAppendNftRules', ($event.target as HTMLInputElement).checked)"
              />
              Append nftables rules
            </label>


          </div>
        </div>
      </div>
    </div>
  </div>
</template>
