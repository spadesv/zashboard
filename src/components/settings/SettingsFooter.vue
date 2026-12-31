<template>
  <footer class="flex shrink-0 flex-col items-center gap-1 text-center text-xs">
    <div class="via-primary/25 mb-2 h-px w-16 bg-linear-to-r from-transparent to-transparent"></div>
    <a
      href="https://github.com/spadesv/zashboard/releases/latest"
      target="_blank"
      rel="noopener noreferrer"
      :title="zashboardVersion"
      class="flex min-h-6 flex-wrap items-center justify-center gap-1.5 text-sm font-medium"
    >
      <svg
        viewBox="105 131 302 250"
        class="fill-base-content size-3.5"
        aria-hidden="true"
      >
        <rect
          x="105"
          y="131"
          width="123"
          height="250"
          rx="38"
          fill-opacity="0.65"
        />
        <rect
          x="251"
          y="131"
          width="156"
          height="109"
          rx="38"
          fill-opacity="0.45"
        />
        <rect
          x="251"
          y="272"
          width="156"
          height="109"
          rx="38"
          fill-opacity="0.85"
        />
      </svg>
      zashboard
      <span class="bg-primary/10 text-primary rounded-full px-2 text-xs leading-5">{{
        revision
      }}</span>
    </a>
    <div class="credits text-base-content/65 leading-6 text-balance">
      Based on
      <a
        href="https://github.com/Zephyruso/zashboard"
        target="_blank"
        rel="noopener noreferrer"
        >Zephyruso</a
      >
      · Maintained by
      <a
        href="https://github.com/spadesv/zashboard"
        target="_blank"
        rel="noopener noreferrer"
        >SpadesV</a
      >
      ·
      <a
        href="https://github.com/spadesv/zashboard/blob/main/LICENSE"
        target="_blank"
        rel="noopener noreferrer"
        >MIT</a
      >
    </div>
  </footer>
</template>

<script setup lang="ts">
import { zashboardVersion } from '@/assembly/version'
import { computed } from 'vue'

const revision = computed(
  () => zashboardVersion.value.match(/-(r\d+)$/)?.[1] ?? zashboardVersion.value,
)
</script>

<style scoped>
.credits a {
  display: inline-block;
  color: color-mix(in srgb, var(--color-base-content) 85%, transparent);
  text-decoration: none;
}

.credits a:hover {
  color: var(--color-primary);
}
</style>
