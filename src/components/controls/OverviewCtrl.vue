<template>
  <CtrlsBar>
    <div class="overview-heading flex h-12 flex-row items-center gap-2 p-2 text-sm">
      <span
        class="overview-heading-name truncate overflow-hidden"
        @mouseenter="checkTruncation"
      >
        {{ getLabelFromBackend(activeBackend!) }}
      </span>
      <BackendVersion class="overview-heading-version" />
    </div>
  </CtrlsBar>
</template>

<script setup lang="ts">
import BackendVersion from '@/components/common/BackendVersion.vue'
import { useCtrlsBar } from '@/composables/use-ctrls-bar'
import { checkTruncation } from '@/helper/tooltip'
import { getLabelFromBackend } from '@/helper/utils'
import { activeBackend } from '@/store/setup'
import CtrlsBar from '../common/CtrlsBar.vue'

useCtrlsBar()
</script>
