<script setup lang="ts">
import { computed } from 'vue'
import QrcodeVue from 'qrcode.vue'

const props = defineProps<{
  open: boolean
  configText: string
  nodeName: string
}>()

defineEmits<{
  (e: 'close'): void
}>()

const isTooBig = computed(() => props.configText.length > 2953) // QR v40 max bytes (binary)
</script>

<template>
  <Transition name="modal-fade">
    <div
      v-if="open"
      class="fixed inset-0 z-50 flex items-center justify-center p-4"
      @click.self="$emit('close')"
    >
      <!-- Backdrop -->
      <div class="absolute inset-0 bg-slate-900/60 backdrop-blur-sm" @click="$emit('close')" />

      <!-- Modal card -->
      <div class="relative z-10 w-full max-w-sm rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <!-- Header -->
        <div class="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div>
            <h2 class="text-sm font-bold text-slate-800">WireGuard QR Code</h2>
            <p class="mt-0.5 text-[11px] text-slate-400">{{ nodeName }}</p>
          </div>
          <button
            type="button"
            class="flex h-7 w-7 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
            @click="$emit('close')"
          >
            ✕
          </button>
        </div>

        <!-- Body -->
        <div class="flex flex-col items-center gap-4 p-6">
          <!-- Warning: config too large -->
          <div
            v-if="isTooBig"
            class="w-full rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-[12px] text-amber-700"
          >
            ⚠️ This configuration is too large to encode as a QR code. Try reducing the number of peers.
          </div>

          <!-- QR code -->
          <div v-else class="flex flex-col items-center gap-3">
            <div class="rounded-xl border border-slate-100 bg-white p-3 shadow-inner">
              <QrcodeVue
                :value="configText"
                :size="256"
                level="M"
                render-as="svg"
              />
            </div>
            <p class="text-center text-[11px] leading-relaxed text-slate-400">
              Scan with the official WireGuard mobile app<br />to import this peer configuration.
            </p>
          </div>
        </div>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
.modal-fade-enter-active,
.modal-fade-leave-active {
  transition: opacity 0.2s ease;
}
.modal-fade-enter-from,
.modal-fade-leave-to {
  opacity: 0;
}
.modal-fade-enter-active .relative,
.modal-fade-leave-active .relative {
  transition: transform 0.2s ease;
}
.modal-fade-enter-from .relative {
  transform: scale(0.95) translateY(8px);
}
</style>
