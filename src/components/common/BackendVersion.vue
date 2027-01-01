<template>
  <span
    class="backend-version border-base-content/10 bg-base-content/5 text-base-content/80 flex min-w-0 items-center gap-1 overflow-hidden rounded-[var(--control-radius,var(--radius-field))] border px-2 py-0.5"
    :role="compact ? 'img' : undefined"
    :aria-label="compact ? versionBadge.label : undefined"
    :title="compact ? versionBadge.label : undefined"
  >
    <CubeIcon
      v-if="compact && versionBadge.compactLabel"
      class="size-[16px] shrink-0 max-[380px]:size-[14px]"
      aria-hidden="true"
    />
    <span
      class="truncate"
      @mouseenter="checkTruncation"
      >{{ compact ? versionBadge.compactLabel : versionBadge.label }}</span
    >
  </span>
</template>

<script setup lang="ts">
import { versionBadge } from '@/assembly/version'
import { checkTruncation } from '@/helper/tooltip'
import { CubeIcon } from '@heroicons/vue/24/outline'

defineProps<{ compact?: boolean }>()
</script>
