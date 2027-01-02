<template>
  <template v-if="hasVisibleApplicationItems">
    <div class="settings-section-label">{{ $t('settingsSectionApplication') }}</div>
    <div class="settings-grid">
      <SettingItem
        :setting-key="k.actions"
        :anchor-key="`${k.actions}.dashboardVersion`"
      >
        <div class="setting-item-label">{{ $t('dashboardVersion') }}</div>
        <VersionLabel
          :version="zashboardVersion"
          href="https://github.com/spadesv/zashboard/releases"
        />
      </SettingItem>
      <SettingItem
        :setting-key="k.actions"
        :anchor-key="`${k.actions}.upgradeDashboard`"
      >
        <div class="setting-item-label">
          {{ $t('upgradeDashboard') }}
          <span class="relative inline-block size-[16px] align-middle">
            <button
              type="button"
              class="dashboard-source-help focus-visible:outline-primary absolute -inset-[6px] grid size-[28px] cursor-pointer place-items-center rounded-full focus-visible:outline-2"
              :aria-label="$t('dashboardSourceTitle')"
              :title="$t('dashboardSourceTitle')"
              @click="showDashboardSource"
            >
              <QuestionMarkCircleIcon
                class="size-[16px]"
                aria-hidden="true"
              />
            </button>
          </span>
        </div>
        <button
          :aria-label="$t('upgradeDashboard')"
          :title="$t('dashboardUpgradeActionHint')"
          class="btn btn-sm setting-action relative"
          :class="{ 'animate-pulse': isUIUpgrading }"
          @click="handlerClickUpgradeUI"
        >
          <ArrowUpCircleIcon class="h-4 w-4" />
          <span
            v-if="isUIUpdateAvailable"
            class="upgrade-available-indicator"
          ></span>
        </button>
      </SettingItem>
      <SettingItem :setting-key="k.actions">
        <div class="setting-item-label">{{ $t('dashboardSettings') }}</div>
        <DashboardSettings icon-only />
      </SettingItem>
      <LanguageSelect />
      <SettingItem :setting-key="k.autoUpgradeDashboard">
        <div class="setting-item-label">{{ $t('autoUpgradeDashboard') }}</div>
        <input
          v-model="autoUpgradeDashboard"
          class="toggle"
          type="checkbox"
        />
      </SettingItem>
    </div>
  </template>

  <template v-if="hasVisibleNetworkItems">
    <div class="settings-section-label">{{ $t('settingsSectionNetworkData') }}</div>
    <div class="settings-grid">
      <SettingItem :setting-key="k.autoDisconnectIdleUDP">
        <div class="setting-item-label">
          {{ $t('autoDisconnectIdleUDP') }}
          <QuestionMarkCircleIcon
            class="h-4 w-4 cursor-pointer"
            @mouseenter="showTip($event, $t('autoDisconnectIdleUDPTip'))"
          />
        </div>
        <input
          v-model="autoDisconnectIdleUDP"
          type="checkbox"
          class="toggle"
        />
      </SettingItem>
      <SettingItem
        :setting-key="k.autoDisconnectIdleUDPTime"
        class="settings-dependent-item"
      >
        <div class="setting-item-label">{{ $t('autoDisconnectIdleUDPTime') }}</div>
        <input
          v-model="autoDisconnectIdleUDPTime"
          type="number"
          class="input input-sm w-20"
        />
        {{ $t('minutesShort') }}
      </SettingItem>
      <SettingItem :setting-key="k.IPInfoAPI">
        <div class="setting-item-label">
          {{ $t('IPInfoAPI') }}
          <QuestionMarkCircleIcon
            class="h-4 w-4 cursor-pointer"
            @mouseenter="showTip($event, $t('IPInfoAPITip'))"
          />
        </div>
        <SelectInput
          v-model="IPInfoAPI"
          class="select select-sm min-w-24"
          :options="
            Object.values(IP_INFO_API)
              .filter((value) => value !== IP_INFO_API.MYIP)
              .map((value) => ({ value, label: value }))
          "
        />
      </SettingItem>
      <SettingItem
        :setting-key="k.geoipCountryDatabaseURL"
        class="max-sm:flex-col max-sm:items-start! max-sm:py-3"
      >
        <div class="setting-item-label">
          {{ $t('geoipCountryDatabaseURL') }}
          <QuestionMarkCircleIcon
            class="h-4 w-4 cursor-pointer"
            @mouseenter="showTip($event, $t('geoipDatabaseURLTip'))"
          />
        </div>
        <TextInput
          v-model="geoipCountryDatabaseURL"
          class="w-full flex-2"
          :clearable="true"
        />
      </SettingItem>
      <SettingItem
        :setting-key="k.geoipASNDatabaseURL"
        class="max-sm:flex-col max-sm:items-start! max-sm:py-3"
      >
        <div class="setting-item-label">
          {{ $t('geoipASNDatabaseURL') }}
          <QuestionMarkCircleIcon
            class="h-4 w-4 cursor-pointer"
            @mouseenter="showTip($event, $t('geoipDatabaseURLTip'))"
          />
        </div>
        <TextInput
          v-model="geoipASNDatabaseURL"
          class="w-full flex-2"
          :clearable="true"
        />
      </SettingItem>
    </div>
  </template>

  <template v-if="hasVisibleInteractionItems">
    <div class="settings-section-label">{{ $t('settingsSectionInteraction') }}</div>
    <div class="settings-grid">
      <SettingItem :setting-key="k.scrollAnimationEffect">
        <div class="setting-item-label">{{ $t('scrollAnimationEffect') }}</div>
        <input
          v-model="scrollAnimationEffect"
          type="checkbox"
          class="toggle"
        />
      </SettingItem>
      <SettingItem :setting-key="k.swipeInPages">
        <div class="setting-item-label">{{ $t('swipeInPages') }}</div>
        <input
          v-model="swipeInPages"
          type="checkbox"
          class="toggle"
        />
      </SettingItem>
      <SettingItem
        :setting-key="k.swipeInTabs"
        class="settings-dependent-item"
      >
        <div class="setting-item-label">{{ $t('swipeInTabs') }}</div>
        <input
          v-model="swipeInTabs"
          type="checkbox"
          class="toggle"
        />
      </SettingItem>
      <SettingItem :setting-key="k.disablePullToRefresh">
        <div class="setting-item-label">
          {{ $t('disablePullToRefresh') }}
          <QuestionMarkCircleIcon
            class="h-4 w-4 cursor-pointer"
            @mouseenter="showTip($event, $t('disablePullToRefreshTip'))"
          />
        </div>
        <input
          v-model="disablePullToRefresh"
          type="checkbox"
          class="toggle"
        />
      </SettingItem>
      <KeyboardShortcutsSettings v-if="isVisibleShortcuts" />
    </div>
  </template>
</template>

<script lang="ts">
// Keep the manual upgrade lock across Settings remounts until reload.
let upgradingSession: AbortSignal | undefined
</script>

<script setup lang="ts">
import { backendSignal } from '@/store/setup'
import {
  dashboardUpgradeSource,
  isUIUpdateAvailable,
  upgradeUI,
  zashboardVersion,
} from '@/assembly/version'
import DashboardSettings from '@/components/common/DashboardSettings.vue'
import SelectInput from '@/components/common/SelectInput.vue'
import TextInput from '@/components/common/TextInput.vue'
import KeyboardShortcutsSettings from '@/components/settings/general/KeyboardShortcutsSettings.vue'
import LanguageSelect from '@/components/settings/general/LanguageSelect.vue'
import VersionLabel from '@/components/settings/VersionLabel.vue'
import SettingItem from '@/components/settings/SettingItem.vue'
import { useIsSettingVisible } from '@/composables/use-setting-visibility'
import { GENERAL_ITEM_KEYS } from '@/config/settings-items'
import { IP_INFO_API } from '@/constant'
import { handlerUpgradeSuccess } from '@/helper'
import { showConfirmDialog } from '@/helper/confirm-dialog'
import { notifyActionPending } from '@/helper/notification'
import { notifyRequestError } from '@/helper/request-error'
import { useTooltip } from '@/composables/use-tooltip'
import {
  autoDisconnectIdleUDP,
  autoDisconnectIdleUDPTime,
  autoUpgradeDashboard,
  disablePullToRefresh,
  geoipASNDatabaseURL,
  geoipCountryDatabaseURL,
  IPInfoAPI,
  scrollAnimationEffect,
  swipeInPages,
  swipeInTabs,
} from '@/store/settings'
import { ArrowUpCircleIcon, QuestionMarkCircleIcon } from '@heroicons/vue/24/outline'
import { computed, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'

const { showTip } = useTooltip()
const k = GENERAL_ITEM_KEYS

const isVisibleActions = useIsSettingVisible(k.actions)
const isVisibleLanguage = useIsSettingVisible(k.language)
const isVisibleAutoUpgrade = useIsSettingVisible(k.autoUpgradeDashboard)
const isVisibleAutoDisconnectIdleUDP = useIsSettingVisible(k.autoDisconnectIdleUDP)
const isVisibleAutoDisconnectIdleUDPTime = useIsSettingVisible(k.autoDisconnectIdleUDPTime)
const isVisibleIPInfoAPI = useIsSettingVisible(k.IPInfoAPI)
const isVisibleGeoipCountryDatabaseURL = useIsSettingVisible(k.geoipCountryDatabaseURL)
const isVisibleGeoipASNDatabaseURL = useIsSettingVisible(k.geoipASNDatabaseURL)
const isVisibleScrollAnimationEffect = useIsSettingVisible(k.scrollAnimationEffect)
const isVisibleSwipeInPages = useIsSettingVisible(k.swipeInPages)
const isVisibleSwipeInTabs = useIsSettingVisible(k.swipeInTabs)
const isVisibleDisablePullToRefresh = useIsSettingVisible(k.disablePullToRefresh)
const isVisibleShortcuts = useIsSettingVisible(k.keyboardShortcuts)

const hasVisibleApplicationItems = computed(
  () => isVisibleActions.value || isVisibleLanguage.value || isVisibleAutoUpgrade.value,
)
const hasVisibleNetworkItems = computed(
  () =>
    isVisibleAutoDisconnectIdleUDP.value ||
    isVisibleAutoDisconnectIdleUDPTime.value ||
    isVisibleIPInfoAPI.value ||
    isVisibleGeoipCountryDatabaseURL.value ||
    isVisibleGeoipASNDatabaseURL.value,
)
const hasVisibleInteractionItems = computed(
  () =>
    isVisibleScrollAnimationEffect.value ||
    isVisibleSwipeInPages.value ||
    isVisibleSwipeInTabs.value ||
    isVisibleDisablePullToRefresh.value ||
    isVisibleShortcuts.value,
)

const { t } = useI18n()
const showDashboardSource = () =>
  showConfirmDialog({
    signal: backendSignal.value,
    title: t('dashboardSourceTitle'),
    message: 'dashboardSourceHelp',
    copyUrl: dashboardUpgradeSource,
    informationOnly: true,
    confirmText: t('close'),
  })

const pending = shallowRef<AbortSignal>()
const isUIUpgrading = computed(() => pending.value === backendSignal.value)
const handlerClickUpgradeUI = async () => {
  const signal = backendSignal.value
  if (upgradingSession === signal) return
  upgradingSession = signal
  let upgraded = false
  let notifyKey: string | undefined
  try {
    upgraded = await upgradeUI(false, () => {
      pending.value = signal
      notifyKey = notifyActionPending('upgradeDashboard')
    })
    if (signal.aborted || !upgraded) return
    handlerUpgradeSuccess(notifyKey)
    setTimeout(() => {
      if (!signal.aborted) window.location.reload()
    }, 1000)
  } catch (error) {
    if (!signal.aborted) notifyRequestError(error, notifyKey)
  } finally {
    if (!upgraded && upgradingSession === signal) upgradingSession = undefined
    if (pending.value === signal) pending.value = undefined
  }
}
</script>
