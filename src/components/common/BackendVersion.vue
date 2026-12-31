<template>
  <component
    :is="href ? 'a' : 'span'"
    v-bind="href ? { href, target: '_blank', rel: 'noopener noreferrer' } : {}"
    class="backend-version border-base-content/10 bg-base-content/5 text-base-content/80 flex min-w-0 items-center gap-1 overflow-hidden rounded-[var(--control-radius,var(--radius-field))] border px-2 py-0.5"
  >
    <CubeIcon
      v-if="variant"
      class="size-4 shrink-0"
    />
    <span
      class="truncate"
      @mouseenter="checkTruncation"
      >{{ variant ? version : versionBadge.label }}</span
    >
  </component>
</template>

<script setup lang="ts">
import { version, versionBadge } from '@/assembly/version'
import { checkTruncation } from '@/helper/tooltip'
import { CubeIcon } from '@heroicons/vue/24/outline'
import { computed } from 'vue'

const props = defineProps<{ variant?: 'sidebar' | 'settings' }>()
const href = computed(() => props.variant === 'settings' && versionBadge.value.url)
</script>
