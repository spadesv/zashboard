<template>
  <div class="flex flex-col gap-2 p-2 text-sm">
    <SidebarStatistics />
    <BackendSwitch />
    <div class="flex items-center gap-2">
      <SidebarButtons />
      <SettingsSearch
        sidebar
        class="min-w-0 flex-1"
        @select="enterSection"
        @customize="customizationOpen = true"
      />
      <SettingsCustomizationDialog v-model="customizationOpen" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useSettingsSection } from '@/composables/use-settings-section'
import SettingsSearch from '../settings/SettingsSearch.vue'
import SettingsCustomizationDialog from '../settings/SettingsCustomizationDialog.vue'
import BackendSwitch from '../settings/backend/BackendSwitch.vue'
import SidebarButtons from './SidebarButtons.vue'
import SidebarStatistics from './SidebarStatistics.vue'

const { enterSection } = useSettingsSection()
const customizationOpen = ref(false)
</script>
