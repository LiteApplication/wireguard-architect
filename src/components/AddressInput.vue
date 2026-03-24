<script setup>
import { computed } from 'vue'

const props = defineProps({
  label: {
    type: String,
    required: true,
  },
  modelValue: {
    type: String,
    default: '',
  },
  placeholder: {
    type: String,
    default: '',
  },
  mode: {
    type: String,
    default: 'ip',
    validator: (value) => ['ip', 'endpoint'].includes(value),
  },
  resolvedDns: {
    type: String,
    default: '',
  },
})

const emit = defineEmits(['update:modelValue'])

function isIPv4(value) {
  const parts = value.split('.')
  if (parts.length !== 4) {
    return false
  }

  for (const part of parts) {
    if (!/^\d+$/.test(part)) {
      return false
    }
    const number = Number(part)
    if (number < 0 || number > 255) {
      return false
    }
  }

  return true
}

function validateIpCidr(value) {
  if (!value) {
    return ''
  }

  const [ip, cidr] = value.split('/')
  if (!isIPv4(ip)) {
    return 'Use IPv4 format like 10.0.0.2 or 10.0.0.2/32.'
  }

  if (typeof cidr === 'undefined') {
    return ''
  }

  if (!/^\d+$/.test(cidr)) {
    return 'CIDR must be a number between 0 and 32.'
  }

  const cidrNum = Number(cidr)
  if (cidrNum < 0 || cidrNum > 32) {
    return 'CIDR must be between 0 and 32.'
  }

  return ''
}

function validateEndpoint(value) {
  if (!value) {
    return ''
  }

  const parts = value.split(':')
  if (parts.length !== 2) {
    return 'Use host:port, for example vpn.example.com:51820.'
  }

  const [host, portText] = parts
  if (!host || !portText) {
    return 'Endpoint requires both host and port.'
  }

  const isHostIPv4 = isIPv4(host)
  const isHostName = /^([a-zA-Z0-9-]+\.)*[a-zA-Z0-9-]+$/.test(host)
  if (!isHostIPv4 && !isHostName) {
    return 'Host must be a domain name or IPv4 address.'
  }

  if (!/^\d+$/.test(portText)) {
    return 'Port must be numeric.'
  }

  const port = Number(portText)
  if (port < 1 || port > 65535) {
    return 'Port must be between 1 and 65535.'
  }

  return ''
}

const validationError = computed(() => {
  if (props.mode === 'endpoint') {
    return validateEndpoint(props.modelValue.trim())
  }
  return validateIpCidr(props.modelValue.trim())
})

const inputClasses = computed(() => {
  if (validationError.value) {
    return 'w-full rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm outline-none transition focus:border-red-500'
  }
  return 'w-full rounded-md border border-slate-200 px-3 py-2 text-sm outline-none transition focus:border-blue-500'
})

function onInput(event) {
  emit('update:modelValue', event.target.value)
}
</script>

<template>
  <div>
    <label class="mb-1 block text-[10px] font-bold uppercase text-slate-500">{{ label }}</label>
    <input
      :value="modelValue"
      type="text"
      :placeholder="placeholder"
      :class="inputClasses"
      @input="onInput"
    />
    <p v-if="validationError" class="mt-1 text-[10px] text-red-600">{{ validationError }}</p>
    <p v-if="mode === 'endpoint' && !validationError && resolvedDns" class="mt-1 text-[10px] text-blue-600">
      Resolved IP: {{ resolvedDns }}
    </p>
  </div>
</template>
