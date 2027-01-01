<template>
  <span
    class="backend-version border-base-content/10 bg-base-content/5 text-base-content/80 flex min-w-0 items-center gap-1 overflow-hidden rounded-[var(--control-radius,var(--radius-field))] border px-2 py-0.5"
  >
    <span
      class="truncate"
      @mouseenter="checkTruncation"
      >{{ versionBadge.label }}</span
    >
  </span>
</template>

<script setup lang="ts">
import { versionBadge } from '@/assembly/version'
import { checkTruncation } from '@/helper/tooltip'
</script>
