<template>
  <component
    :is="href ? 'a' : 'span'"
    v-bind="href ? { href, target: '_blank', rel: 'noopener noreferrer' } : {}"
    class="backend-version border-base-content/10 bg-base-content/5 text-base-content/80 min-w-0 truncate rounded-[var(--control-radius,var(--radius-field))] border px-2 py-0.5"
    @mouseenter="checkTruncation"
    >{{ versionBadge.label }}</component
  >
</template>

<script setup lang="ts">
import { versionBadge } from '@/assembly/version'
import { checkTruncation } from '@/helper/tooltip'
import { computed } from 'vue'

const props = defineProps<{ link?: boolean }>()
const href = computed(() => props.link && versionBadge.value.url)
</script>
