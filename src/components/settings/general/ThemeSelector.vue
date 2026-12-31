<template>
  <SelectInput
    v-model="theme"
    class="select select-sm w-48 max-w-full min-w-0"
    :options="themes"
    panel-class="p-0!"
    option-class="rounded-none!"
  >
    <template #option="{ option }">
      <span class="flex items-center gap-2">
        <span class="bg-primary rounded-field h-3 w-5 flex-none shadow"></span>
        <span class="truncate">{{ option.label }}</span>
      </span>
    </template>
  </SelectInput>
</template>

<script setup lang="ts">
import SelectInput from '@/components/common/SelectInput.vue'
import { themeOptions } from '@/constant'
import { selectableThemes } from '@/store/settings'
import { computed } from 'vue'

const theme = defineModel<string>('value', {
  type: String,
  required: true,
})

const themes = computed(() => [
  ...themeOptions,
  ...selectableThemes.value.map(({ definition, value }) => ({
    value,
    label: definition.name,
    theme: value,
  })),
])
</script>
