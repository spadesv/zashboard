<template>
  <div
    ref="group"
    class="appearance-mode-control"
    :class="{ 'appearance-mode-touch': compactHeader }"
    :style="{ '--mode-index': APPEARANCE_MODES.indexOf(appearanceMode) }"
    role="radiogroup"
    :aria-label="$t('autoSwitchTheme')"
    @keydown="handleKey"
  >
    <button
      v-for="mode in APPEARANCE_MODES"
      :key="mode"
      type="button"
      role="radio"
      :data-mode="mode"
      :aria-checked="appearanceMode === mode"
      :aria-label="$t(labels[mode])"
      :title="$t(labels[mode])"
      :tabindex="appearanceMode === mode ? 0 : -1"
      @click="appearanceMode = mode"
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="1.9"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <template v-if="mode === 'auto'">
          <circle
            cx="12"
            cy="12"
            r="8"
          />
          <path
            d="M12 4a8 8 0 0 1 0 16z"
            fill="currentColor"
          />
        </template>
        <template v-else-if="mode === 'light'">
          <circle
            cx="12"
            cy="12"
            r="4"
          />
          <path
            d="M12 2.8v2M12 19.2v2M2.8 12h2M19.2 12h2M5.5 5.5l1.4 1.4M17.1 17.1l1.4 1.4M5.5 18.5l1.4-1.4M17.1 6.9l1.4-1.4"
          />
        </template>
        <path
          v-else
          d="M19.5 14.6A8 8 0 0 1 9.4 4.5a8 8 0 1 0 10.1 10.1z"
        />
      </svg>
    </button>
  </div>
</template>

<script setup lang="ts">
import { APPEARANCE_MODES } from '@/helper/appearance-mode'
import { useMediaQuery } from '@vueuse/core'
import { appearanceMode } from '@/store/settings'
import { ref } from 'vue'

const labels = {
  auto: 'appearanceModeAuto',
  light: 'appearanceModeLight',
  dark: 'appearanceModeDark',
} as const
const compactHeader = useMediaQuery(
  '(width < 48rem), (pointer: coarse) and (orientation: landscape) and (height <= 32rem)',
)
const group = ref<HTMLDivElement>()
const handleKey = (event: KeyboardEvent) => {
  const index = APPEARANCE_MODES.indexOf(appearanceMode.value)
  const count = APPEARANCE_MODES.length
  let next = index
  switch (event.key) {
    case 'ArrowRight':
    case 'ArrowDown':
      next = (index + 1) % count
      break
    case 'ArrowLeft':
    case 'ArrowUp':
      next = (index + count - 1) % count
      break
    case 'Home':
      next = 0
      break
    case 'End':
      next = count - 1
      break
    default:
      return
  }
  event.preventDefault()
  appearanceMode.value = APPEARANCE_MODES[next]
  group.value?.querySelectorAll('button')[next]?.focus()
}
</script>

<style scoped>
.appearance-mode-control {
  --segment-width: 32px;
  --segment-height: 26px;
  position: relative;
  display: inline-flex;
  flex: none;
  isolation: isolate;
  padding: 2px;
  width: calc(3 * var(--segment-width) + 4px);
  height: calc(var(--segment-height) + 4px);
  background: var(--segment-track, color-mix(in srgb, var(--color-base-content) 9%, transparent));
  border-radius: var(--control-radius, 11px);
}

.appearance-mode-control::before {
  content: '';
  position: absolute;
  z-index: -1;
  inset: 2px auto 2px 2px;
  width: var(--segment-width);
  border-radius: var(--control-radius, 9px);
  background: var(
    --segment-thumb,
    color-mix(in srgb, var(--color-base-content) 20%, var(--color-base-100))
  );
  box-shadow:
    0 1px 3px rgba(15, 23, 42, 0.12),
    0 0 0 0.5px rgba(15, 23, 42, 0.04);
  transform: translateX(calc(var(--mode-index) * var(--segment-width)));
  transition: transform 250ms cubic-bezier(0.25, 0.1, 0.25, 1);
}

.appearance-mode-control button {
  position: relative;
  display: grid;
  place-items: center;
  flex: 0 0 var(--segment-width);
  height: var(--segment-height);
  padding: 0;
  border: 0;
  border-radius: var(--control-radius, 9px);
  background: transparent;
  color: color-mix(in srgb, var(--color-base-content) 62%, transparent);
  cursor: pointer;
}

.appearance-mode-control button[aria-checked='true'] {
  color: var(--color-base-content);
}
@media (hover: hover) and (pointer: fine) {
  .appearance-mode-control button:not([aria-checked='true']):hover {
    color: color-mix(in srgb, var(--color-base-content) 85%, transparent);
    background-color: color-mix(in srgb, var(--color-base-content) 5%, transparent);
  }
}

.appearance-mode-control button:focus-visible {
  outline: 2px solid var(--color-primary);
  outline-offset: -2px;
}
.appearance-mode-control svg {
  width: 15px;
  height: 15px;
}

.appearance-mode-touch {
  --segment-width: 36px;
  --segment-height: 32px;
}
.appearance-mode-touch svg {
  width: 18px;
  height: 18px;
}
.appearance-mode-touch button::after {
  content: '';
  position: absolute;
  inset: -6px 0;
}

@media (prefers-reduced-motion: reduce) {
  .appearance-mode-control::before {
    transition: none;
  }
}
</style>
