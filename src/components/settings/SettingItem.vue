<template>
  <div
    v-if="shouldRender"
    class="setting-item"
    :id="`setting-${anchorKey || settingKey}`"
    :data-setting-key="settingKey"
    tabindex="-1"
  >
    <slot />
  </div>
</template>

<script setup lang="ts">
import { useIsSettingVisible } from '@/composables/use-setting-visibility'
import { toRef } from 'vue'

const props = defineProps<{ settingKey: string; anchorKey?: string }>()
const shouldRender = useIsSettingVisible(toRef(props, 'settingKey'), toRef(props, 'anchorKey'))
</script>
