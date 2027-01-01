<template>
  <div
    v-for="port in ports"
    :key="port.key"
    class="setting-item"
  >
    <label
      :for="`port-${port.key}`"
      class="setting-item-label"
    >
      {{ $t(port.label) }}
    </label>
    <input
      :id="`port-${port.key}`"
      :value="configs?.[port.key] ?? ''"
      class="input input-sm h-8 w-22 shrink-0 text-center"
      type="number"
      inputmode="numeric"
      min="0"
      max="65535"
      @change="handleChange(port.key, $event)"
    />
  </div>
</template>

<script setup lang="ts">
import { configs, updateConfigs } from '@/assembly/config'
import { notifyRequestError } from '@/helper/request-error'

type PortKey = 'mixed-port' | 'port' | 'socks-port' | 'redir-port' | 'tproxy-port'

type PortItem = {
  label: string
  key: PortKey
}

const ports: PortItem[] = [
  {
    label: 'mixedPort',
    key: 'mixed-port',
  },
  {
    label: 'httpPort',
    key: 'port',
  },
  {
    label: 'socksPort',
    key: 'socks-port',
  },
  {
    label: 'redirPort',
    key: 'redir-port',
  },
  {
    label: 'tproxyPort',
    key: 'tproxy-port',
  },
]

const handleChange = async (key: PortKey, event: Event) => {
  const input = event.target as HTMLInputElement
  const value = Number(input.value)

  try {
    await updateConfigs({ [key]: Number.isNaN(value) ? 0 : value })
  } catch (e) {
    notifyRequestError(e)
    input.value = String(configs.value[key] ?? '')
  }
}
</script>
