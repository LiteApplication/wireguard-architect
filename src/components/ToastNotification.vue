<script setup lang="ts">
defineProps<{
  message?: string;
  visible?: boolean;
}>()
</script>

<template>
  <div
    class="fixed bottom-6 right-6 z-50 flex items-center gap-3 rounded-xl bg-slate-900 px-5 py-3 text-white shadow-2xl transition-transform duration-300"
    :class="visible ? 'translate-y-0' : 'translate-y-32'"
  >
    <span class="text-sm font-medium">{{ message || 'Action successful' }}</span>
  </div>
</template>
