<template>
  <CheckIcon
    v-if="copied"
    class="text-success size-[1.0625rem]"
    aria-hidden="true"
  />
  <svg
    v-else
    class="size-[1.0625rem]"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.65"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <rect
      x="8"
      y="8"
      width="12"
      height="13"
      rx="2"
    />
    <path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h3" />
  </svg>
</template>

<script setup lang="ts">
import { CheckIcon } from '@heroicons/vue/24/outline'

defineProps<{ copied: boolean }>()
</script>
