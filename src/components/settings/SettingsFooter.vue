<template>
  <footer class="settings-footer flex shrink-0 flex-col items-center gap-1 text-center text-xs">
    <div
      class="footer-divider via-primary/25 mb-2 h-px bg-linear-to-r from-transparent to-transparent"
    ></div>
    <div class="footer-brand min-h-6 leading-5">
      <span class="footer-wordmark">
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
      </span>
      <a
        href="https://github.com/spadesv/zashboard/blob/main/CHANGELOG.md"
        target="_blank"
        rel="noopener noreferrer"
        :title="zashboardVersion"
        class="footer-revision rounded-full"
      >
        <template v-if="revisionDigits">
          r<span
            v-for="(digit, index) in revisionDigits"
            :key="index"
            class="revision-digit"
            >{{ digit }}</span
          >
        </template>
        <template v-else>{{ revision }}</template>
      </a>
    </div>
    <div class="credits text-base-content/65 leading-6 text-balance">
      <a
        href="https://github.com/Zephyruso/zashboard"
        target="_blank"
        rel="noopener noreferrer"
        >Zephyruso</a
      >
      · Fork by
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
const revisionDigits = computed(() => revision.value.match(/^r(\d+)$/)?.[1])
</script>

<style scoped>
.settings-footer {
  --brand-logo-size: 0.875rem;
  --brand-gap: 0.375rem;
  --brand-row-offset: 10px;
}
.footer-divider {
  width: 72px;
}
.footer-brand {
  display: flex;
  align-items: center;
  gap: var(--brand-gap);
  max-width: calc(100% - 2 * var(--brand-row-offset));
  font-family: 'Inter', system-ui, sans-serif;
  transform: translateX(var(--brand-row-offset));
}
.footer-wordmark {
  font-size: 15px;
  font-weight: 500;
  display: inline-flex;
  flex: none;
  gap: var(--brand-gap);
  align-items: center;
  white-space: nowrap;
}
.footer-wordmark svg {
  width: var(--brand-logo-size);
  height: var(--brand-logo-size);
  flex: none;
}
.footer-revision {
  background-color: light-dark(#e5e5ea, #3a3a3c);
  color: light-dark(#48484a, #e5e5ea);
  text-decoration: none;
  padding-inline: 7px;
  font-size: 11px;
  font-weight: 400;
  font-variant-numeric: tabular-nums;
  font-kerning: none;
  line-height: 18px;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.revision-digit {
  display: inline-block;
  width: 1ch;
  text-align: center;
}
.credits {
  font-family: 'Fira Sans', system-ui, sans-serif;
  font-size: 11px;
  font-weight: 400;
}
.credits a {
  display: inline-block;
  color: color-mix(in srgb, var(--color-base-content) 85%, transparent);
  text-decoration: none;
}

.footer-revision:hover,
.credits a:hover {
  color: var(--color-primary);
}
</style>
