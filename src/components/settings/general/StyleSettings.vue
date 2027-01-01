<template>
  <template v-if="hasVisibleStyleItems">
    <div class="settings-section-label">
      {{ $t('appearance') }}
    </div>
    <div class="settings-grid">
      <SettingItem :setting-key="k.autoSwitchTheme">
        <div class="setting-item-label">
          {{ $t('autoSwitchTheme') }}
        </div>
        <AppearanceModeControl />
      </SettingItem>
      <SettingItem
        :setting-key="k.defaultTheme"
        class="flex-wrap"
      >
        <div class="setting-item-label shrink-0 whitespace-nowrap">
          {{ $t('defaultTheme') }}
        </div>
        <div class="join flex w-48 max-w-full min-w-0">
          <ThemeSelector
            class="join-item w-auto! min-w-0 flex-1"
            v-model:value="defaultTheme"
          />
          <button
            class="btn btn-sm join-item shrink-0"
            :aria-label="$t('customTheme')"
            @click="customThemeModal = !customThemeModal"
          >
            <PlusIcon class="h-4 w-4" />
          </button>
        </div>
        <CustomTheme v-model:value="customThemeModal" />
      </SettingItem>
      <SettingItem
        :setting-key="k.darkTheme"
        class="flex-wrap"
      >
        <div class="setting-item-label shrink-0 whitespace-nowrap">
          {{ $t('darkTheme') }}
        </div>
        <ThemeSelector v-model:value="darkTheme" />
      </SettingItem>
      <BackgroundSettings />
      <SettingItem :setting-key="k.fonts">
        <div class="setting-item-label">
          {{ $t('fonts') }}
        </div>
        <SelectInput
          class="select select-sm w-48"
          v-model="font"
          :options="fontOptions"
        />
      </SettingItem>
      <SettingItem :setting-key="k.emoji">
        <div class="setting-item-label">{{ $t('emoji') }}</div>
        <SelectInput
          class="select select-sm w-48"
          v-model="emoji"
          :options="Object.values(EMOJIS).map((value) => ({ value, label: value }))"
        />
      </SettingItem>
      <SettingItem :setting-key="k.customCSS">
        <div class="setting-item-label">
          {{ $t('customCSS') }}
        </div>
        <button
          class="btn btn-sm setting-action"
          :aria-label="$t('customCSS')"
          :class="customCSS && 'btn-primary'"
          @click="customCSSModal = !customCSSModal"
        >
          <PencilSquareIcon class="h-4 w-4" />
        </button>
        <CustomCSS v-model:value="customCSSModal" />
      </SettingItem>
    </div>
  </template>
</template>

<script setup lang="ts">
import SettingItem from '@/components/settings/SettingItem.vue'
import SelectInput from '@/components/common/SelectInput.vue'
import { useIsSettingVisible } from '@/composables/use-setting-visibility'
import { GENERAL_ITEM_KEYS } from '@/config/settings-items'
import { fontOptions } from '@/assets/load-fonts'
import { EMOJIS } from '@/constant'
import AppearanceModeControl from '@/components/common/AppearanceModeControl.vue'
import { customCSS, darkTheme, defaultTheme, emoji, font } from '@/store/settings'
import { PencilSquareIcon, PlusIcon } from '@heroicons/vue/24/outline'
import { computed, ref } from 'vue'
import BackgroundSettings from './BackgroundSettings.vue'
import CustomCSS from './CustomCSS.vue'
import CustomTheme from './CustomTheme.vue'
import ThemeSelector from './ThemeSelector.vue'

const customThemeModal = ref(false)
const customCSSModal = ref(false)

const k = GENERAL_ITEM_KEYS
const isVisibleFonts = useIsSettingVisible(k.fonts)
const isVisibleEmoji = useIsSettingVisible(k.emoji)
const isVisibleCustomCSS = useIsSettingVisible(k.customCSS)
const isVisibleCustomBackgroundURL = useIsSettingVisible(k.customBackgroundURL)
const isVisibleTransparent = useIsSettingVisible(k.transparent)
const isVisibleBlur = useIsSettingVisible(k.blurIntensity)
const isVisibleDefaultTheme = useIsSettingVisible(k.defaultTheme)
const isVisibleDarkTheme = useIsSettingVisible(k.darkTheme)
const isVisibleAutoSwitchTheme = useIsSettingVisible(k.autoSwitchTheme)

const hasVisibleStyleItems = computed(() => {
  return (
    isVisibleDefaultTheme.value ||
    isVisibleAutoSwitchTheme.value ||
    isVisibleDarkTheme.value ||
    isVisibleCustomBackgroundURL.value ||
    isVisibleTransparent.value ||
    isVisibleBlur.value ||
    isVisibleFonts.value ||
    isVisibleEmoji.value ||
    isVisibleCustomCSS.value
  )
})
</script>
