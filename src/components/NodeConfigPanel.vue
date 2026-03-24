<script setup lang="ts">
import type { NodeData } from '../types/network'
import AddressInput from './AddressInput.vue'

defineProps<{
  node: NodeData;
  configText?: string;
  resolvedDns?: string;
  nftConfigText?: string;
  sysctlConfigText?: string;
  needsForwarding?: boolean;
}>()

defineEmits<{
  (e: 'close'): void;
  (e: 'regenerate-keys'): void;
  (e: 'update-field', field: keyof NodeData, value: string | number | boolean): void;
  (e: 'download-config'): void;
  (e: 'copy-config'): void;
  (e: 'copy-linux-command'): void;
}>()
</script>

<template>
  <div
    v-if="node"
    class="w-[450px] overflow-y-auto border-l border-slate-200 bg-white shadow-2xl"
  >
    <div class="p-6">
      <div class="mb-6 flex items-center justify-between">
        <h2 class="text-sm font-bold uppercase tracking-wider text-slate-800">Node Configuration</h2>
        <div class="flex gap-2">
          <button
            type="button"
            class="rounded bg-amber-50 px-2 py-1 text-[10px] font-bold text-amber-600 hover:bg-amber-100"
            @click="$emit('regenerate-keys')"
          >
            New Keys
          </button>
          <button type="button" class="text-slate-400 hover:text-slate-600" @click="$emit('close')">x</button>
        </div>
      </div>

      <div class="mb-6 grid grid-cols-1 gap-4 md:grid-cols-2">
        <div class="md:col-span-2">
          <label class="mb-1 block text-[10px] font-bold uppercase text-slate-500">Node Name</label>
          <input
            :value="node.name"
            type="text"
            class="w-full rounded-md border border-slate-200 px-3 py-2 text-sm outline-none transition focus:border-blue-500"
            @input="$emit('update-field', 'name', ($event.target as HTMLInputElement).value)"
          />
        </div>
        
        <div class="md:col-span-2">
          <label class="mb-1 flex cursor-pointer items-center gap-2 text-[10px] font-bold uppercase text-slate-500">
            <input
              type="checkbox"
              :checked="node.isExternal"
              @change="$emit('update-field', 'isExternal', ($event.target as HTMLInputElement).checked)"
            />
            External Node (Public Key Only)
          </label>
        </div>
        
        <div v-if="node.isExternal" class="md:col-span-2">
          <label class="mb-1 block text-[10px] font-bold uppercase text-slate-500">Public Key</label>
          <input
            :value="node.publicKey"
            type="text"
            placeholder="Paste public key here"
            class="w-full rounded-md border border-slate-200 px-3 py-2 text-sm outline-none transition focus:border-blue-500"
            @input="$emit('update-field', 'publicKey', ($event.target as HTMLInputElement).value)"
          />
        </div>
        <div>
          <AddressInput
            label="Tunnel IP"
            :model-value="node.address"
            placeholder="Auto-calculated"
            mode="ip"
            @update:model-value="$emit('update-field', 'address', $event)"
          />
        </div>
        <div>
          <AddressInput
            label="Public Endpoint:Port"
            :model-value="node.endpoint"
            placeholder="vpn.example.com:51820"
            mode="endpoint"
            :resolved-dns="resolvedDns"
            @update:model-value="$emit('update-field', 'endpoint', $event)"
          />
        </div>
        <div>
          <label class="mb-1 block text-[10px] font-bold uppercase text-slate-500">Listen Port (1-65535)</label>
          <input
            :value="node.listenPort"
            type="number"
            min="1"
            max="65535"
            class="w-full rounded-md border border-slate-200 px-3 py-2 text-sm outline-none"
            @input="$emit('update-field', 'listenPort', ($event.target as HTMLInputElement).value)"
          />
        </div>
        <div>
          <label class="mb-1 block text-[10px] font-bold uppercase text-slate-500">Keepalive (Override)</label>
          <input
            :value="node.keepalive"
            type="number"
            placeholder="Default"
            class="w-full rounded-md border border-slate-200 px-3 py-2 text-sm outline-none"
            @input="$emit('update-field', 'keepalive', ($event.target as HTMLInputElement).value)"
          />
        </div>
        <div class="md:col-span-2">
          <label class="mb-1 block text-[10px] font-bold uppercase text-slate-500">Accessible Subnets (CSV)</label>
          <input
            :value="node.subnets"
            type="text"
            placeholder="192.168.1.0/24, 172.16.0.0/12"
            class="w-full rounded-md border border-slate-200 px-3 py-2 text-sm outline-none"
            @input="$emit('update-field', 'subnets', ($event.target as HTMLInputElement).value)"
          />
        </div>
      </div>

      <div class="border-t border-slate-100 pt-6">
        <div class="mb-3 flex items-center justify-between">
          <h3 class="text-[10px] font-bold uppercase tracking-widest text-slate-400">Configuration Output</h3>
          <div class="flex gap-2">
            <button type="button" class="rounded bg-slate-100 px-2 py-1 text-[10px] font-bold hover:bg-slate-200" @click="$emit('download-config')">.CONF</button>
            <button type="button" class="rounded bg-blue-50 px-2 py-1 text-[10px] font-bold text-blue-600 hover:bg-blue-100" @click="$emit('copy-linux-command')">LINUX CMD</button>
            <button type="button" class="rounded bg-blue-600 px-2 py-1 text-[10px] font-bold text-white hover:bg-blue-700" @click="$emit('copy-config')">COPY</button>
          </div>
        </div>

        <details open class="rounded-lg border border-slate-200 bg-white">
          <summary class="cursor-pointer px-3 py-2 text-[11px] font-bold uppercase tracking-wide text-slate-700">
            WireGuard Configuration
          </summary>
          <pre class="config-pre min-h-[280px] overflow-x-auto border-t border-slate-800 bg-slate-900 p-4 font-mono text-[11px] leading-relaxed text-blue-300">{{ configText }}</pre>
        </details>

        <details v-if="needsForwarding" class="mt-3 rounded-lg border border-slate-200 bg-white">
          <summary class="cursor-pointer px-3 py-2 text-[11px] font-bold uppercase tracking-wide text-slate-700">
            nftables Snippet
          </summary>
          <pre class="mt-0 overflow-x-auto border-t border-slate-800 bg-slate-900 p-4 font-mono text-[11px] leading-relaxed text-emerald-300">{{ nftConfigText }}</pre>
        </details>

        <details v-if="needsForwarding" class="mt-3 rounded-lg border border-slate-200 bg-white">
          <summary class="cursor-pointer px-3 py-2 text-[11px] font-bold uppercase tracking-wide text-slate-700">
            sysctl Snippet
          </summary>
          <pre class="mt-0 overflow-x-auto border-t border-slate-800 bg-slate-900 p-4 font-mono text-[11px] leading-relaxed text-amber-300">{{ sysctlConfigText }}</pre>
        </details>
      </div>
    </div>
  </div>
</template>
