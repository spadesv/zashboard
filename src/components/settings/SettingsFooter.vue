<template>
  <footer class="settings-footer flex shrink-0 flex-col items-center gap-1 text-center text-xs">
    <div
      class="footer-divider via-primary/25 mb-2 h-px bg-linear-to-r from-transparent to-transparent"
    ></div>
    <a
      href="https://github.com/spadesv/zashboard/releases/latest"
      target="_blank"
      rel="noopener noreferrer"
      :title="zashboardVersion"
      class="footer-brand min-h-6 text-sm font-medium"
    >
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
      <span
        class="footer-revision bg-primary/10 text-primary rounded-full px-2 text-xs leading-5"
        >{{ revision }}</span
      >
    </a>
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
</script>

<style scoped>
.settings-footer {
  --brand-logo-size: 0.875rem;
  --brand-gap: 0.375rem;
  --brand-optical-offset: calc((var(--brand-logo-size) + var(--brand-gap)) / 2);
}
.footer-divider {
  width: 72px;
  transform: translateX(var(--brand-optical-offset));
}
.footer-brand {
  display: grid;
  width: 100%;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  column-gap: var(--brand-gap);
  align-items: center;
}
.footer-wordmark {
  grid-column: 2;
  display: inline-flex;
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
  grid-column: 3;
  justify-self: start;
  max-width: 100%;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.credits {
  max-width: calc(100% - 2 * var(--brand-optical-offset));
  transform: translateX(var(--brand-optical-offset));
  font-size: 0.6875rem;
}
.credits a {
  display: inline-block;
  color: color-mix(in srgb, var(--color-base-content) 85%, transparent);
  text-decoration: none;
}

.credits a:hover {
  color: var(--color-primary);
}
</style>
