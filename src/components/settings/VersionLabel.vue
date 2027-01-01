<template>
  <component
    :is="href ? 'a' : 'span'"
    v-bind="href ? { href, target: '_blank', rel: 'noopener noreferrer' } : {}"
    class="border-base-content/10 bg-base-content/5 text-base-content/80 min-w-0 truncate rounded-[var(--control-radius,var(--radius-field))] border px-2 py-0.5"
    :class="href && 'hover:text-primary'"
    @mouseenter="checkTruncation"
    >{{ version }}</component
  >
</template>

<script setup lang="ts">
import { checkTruncation } from '@/helper/tooltip'

defineProps<{ version: string; href?: string }>()
</script>
