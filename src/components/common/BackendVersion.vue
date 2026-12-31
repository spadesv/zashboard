<template>
  <div
    class="border-base-content/10 bg-base-content/5 text-base-content/80 flex min-w-0 items-center gap-1 overflow-hidden rounded-[var(--control-radius,var(--radius-field))] border px-2 py-0.5"
  >
    <CubeIcon class="h-4 w-4 shrink-0" />
    <span
      class="truncate"
      @mouseenter="checkTruncation"
      >{{ version }}</span
    >
  </div>
</template>

<script setup lang="ts">
import { version } from '@/assembly/version'
import { checkTruncation } from '@/helper/tooltip'
import { CubeIcon } from '@heroicons/vue/24/outline'
</script>
