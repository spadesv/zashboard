<template>
  <CtrlsBar class="overview-bar">
    <div
      class="overview-heading flex items-center text-sm"
      :class="{ 'mobile-topbar': isMiddleScreen }"
    >
      <div class="overview-heading-identity flex min-w-0 flex-1 items-center gap-2">
        <span
          class="overview-heading-name truncate overflow-hidden"
          @mouseenter="checkTruncation"
        >
          {{ getLabelFromBackend(activeBackend!) }}
        </span>
        <BackendVersion
          v-if="version"
          compact
          class="overview-heading-version"
        />
      </div>
      <AppearanceModeControl class="ml-auto" />
    </div>
  </CtrlsBar>
</template>

<script setup lang="ts">
import { version } from '@/assembly/version'
import AppearanceModeControl from '@/components/common/AppearanceModeControl.vue'
import BackendVersion from '@/components/common/BackendVersion.vue'
import { useCtrlsBar } from '@/composables/use-ctrls-bar'
import { checkTruncation } from '@/helper/tooltip'
import { isMiddleScreen } from '@/helper/utils'
import { getLabelFromBackend } from '@/helper/utils'
import { activeBackend } from '@/store/setup'
import CtrlsBar from '../common/CtrlsBar.vue'

useCtrlsBar()
</script>

<style scoped>
.overview-bar {
  margin-inline: 12px;
  padding-top: 0;
  top: 8px;
}

/* Include the safe area in the fixed bar's measured height. */
.overview-bar.fixed .overview-heading {
  margin-top: env(safe-area-inset-top, 0px);
}

.overview-bar.fixed {
  background: none;
  -webkit-backdrop-filter: none;
  backdrop-filter: none;
  box-shadow: none;
}

.overview-bar.sticky,
.overview-bar.fixed .overview-heading {
  border-radius: var(--overview-radius, var(--control-radius, var(--radius-box)));
  box-shadow: 0 2px 8px color-mix(in srgb, var(--color-base-content) 6%, transparent);
}

.overview-bar.sticky {
  --header-offset: calc(env(safe-area-inset-top, 0px) + 8px);
  margin-top: var(--header-offset);
  top: var(--header-offset);
}

:root:is([data-theme='carbon-light'], [data-theme='carbon-dark']) .overview-bar {
  --overview-radius: 12px;
}

.overview-bar::after,
.overview-heading::after {
  display: none;
}

.overview-heading {
  height: 60px;
  padding-inline: 12px;
  gap: 8px;
}

.overview-heading-name {
  min-width: 0;
  font-size: 16px;
  font-weight: 600;
}

.overview-heading-version {
  flex-shrink: 0;
  max-width: 60%;
  font-size: 13px;
}

@media (width < 48rem), (pointer: coarse) and (orientation: landscape) and (height <= 32rem) {
  .overview-heading {
    height: 56px;
  }
}
@media (width < 48rem) {
  .overview-heading-identity {
    gap: 6px;
  }
  .overview-heading-version {
    max-width: 65%;
    flex-shrink: 1;
  }
}
@media (width < 380px) {
  .overview-heading-identity {
    flex-direction: column;
    align-items: flex-start;
    justify-content: center;
    gap: 2px;
  }
  .overview-heading-name {
    line-height: 18px;
    max-width: 100%;
  }
  .overview-heading-version {
    max-width: 100%;
    font-size: 11px;
    line-height: 14px;
    padding-block: 1px;
  }
}
</style>
