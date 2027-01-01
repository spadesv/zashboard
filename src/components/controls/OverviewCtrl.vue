<template>
  <CtrlsBar>
    <div class="overview-heading flex h-12 flex-row items-center gap-2 p-2 text-sm">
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
import { getLabelFromBackend } from '@/helper/utils'
import { activeBackend } from '@/store/setup'
import CtrlsBar from '../common/CtrlsBar.vue'

useCtrlsBar()
</script>

<style scoped>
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
