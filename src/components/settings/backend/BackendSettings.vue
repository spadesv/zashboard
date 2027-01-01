<template>
  <div
    v-if="hasVisibleItems"
    class="text-sm"
  >
    <template v-if="isVisibleBackendSwitch">
      <div class="settings-section-label">{{ $t('settingsSectionCurrentBackend') }}</div>
      <div class="settings-grid">
        <SettingItem
          :setting-key="k.backend"
          class="py-3"
        >
          <div class="flex w-full flex-col gap-3">
            <div class="flex items-center gap-2 px-1">
              <span class="shrink-0 font-semibold">{{ $t('backend') }}</span>
            </div>
            <BackendSwitch :show-actions="false" />
          </div>
        </SettingItem>
      </div>
    </template>

    <template v-if="hasVisibleActions">
      <div class="settings-section-label">{{ $t('settingsSectionCoreOperations') }}</div>
      <div class="settings-grid">
        <SettingItem :setting-key="k.coreVersion">
          <div class="setting-item-label">{{ $t('coreVersion') }}</div>
          <VersionLabel
            class="backend-version"
            :version="version"
            :href="versionBadge.url"
          />
        </SettingItem>
        <SettingItem
          v-for="action in backendActions"
          :key="action.key"
          :setting-key="action.key"
        >
          <div class="setting-item-label">{{ $t(action.label) }}</div>
          <button
            :class="[
              'btn btn-sm relative min-w-11',
              action.key === k.upgradeCore &&
                action.locked &&
                'disabled:bg-error/10 disabled:text-error',
            ]"
            :disabled="action.running || action.locked"
            :aria-label="$t(action.label)"
            @click="action.run()"
          >
            <span
              v-if="action.running"
              class="loading loading-spinner h-4 w-4"
            ></span>
            <component
              :is="action.icon"
              v-else
              class="h-4 w-4"
            />
            <span
              v-if="action.updateAvailable"
              class="upgrade-available-indicator pointer-events-none absolute top-1.5 right-1.5 size-1.5 rounded-full bg-current"
            ></span>
          </button>
        </SettingItem>
      </div>
    </template>

    <template v-if="hasVisibleNetworkSettings">
      <div class="settings-section-label">{{ $t('settingsSectionNetworkListening') }}</div>
      <div class="settings-grid">
        <SettingItem
          :setting-key="k.ports"
          class="py-3"
        >
          <div class="flex w-full flex-col gap-3">
            <div class="setting-item-label">{{ $t('ports') }}</div>
            <BackendPortsGrid />
          </div>
        </SettingItem>
        <SettingItem :setting-key="k.tunMode">
          <div class="setting-item-label">{{ $t('tunMode') }}</div>
          <input
            :checked="configs!.tun.enable"
            class="toggle"
            type="checkbox"
            @change="changeToggle('tun', $event)"
          />
        </SettingItem>
        <SettingItem
          :setting-key="k.tunStack"
          class="settings-dependent-item"
        >
          <div class="setting-item-label">{{ $t('tunStack') }}</div>
          <SelectInput
            :model-value="configs.tun?.stack ?? ''"
            @update:model-value="changeStack"
            class="select select-sm min-w-24"
            :options="tunStackOptions"
          />
        </SettingItem>
        <SettingItem :setting-key="k.allowLan">
          <div class="setting-item-label">{{ $t('allowLan') }}</div>
          <input
            :checked="configs!['allow-lan']"
            class="toggle"
            type="checkbox"
            @change="changeToggle('allow-lan', $event)"
          />
        </SettingItem>
      </div>
    </template>

    <template v-if="hasVisibleUpgradeSettings">
      <div class="settings-section-label">{{ $t('settingsSectionCoreUpdates') }}</div>
      <div class="settings-grid">
        <SettingItem :setting-key="k.checkCoreUpgrade">
          <div class="setting-item-label">{{ $t('checkCoreUpgrade') }}</div>
          <input
            v-model="checkUpgradeCore"
            class="toggle"
            type="checkbox"
            @change="handlerCheckUpgradeCoreChange"
          />
        </SettingItem>
        <SettingItem
          :setting-key="k.autoUpgradeCore"
          class="settings-dependent-item"
        >
          <div class="setting-item-label">{{ $t('autoUpgradeCore') }}</div>
          <input
            :checked="coreUpgradeAllowed && autoUpgradeCore"
            :disabled="!coreUpgradeAllowed"
            @change="autoUpgradeCore = !autoUpgradeCore"
            class="toggle"
            type="checkbox"
          />
        </SettingItem>
      </div>
    </template>

    <template v-if="isVisibleDnsQuery">
      <div class="settings-section-label">{{ $t('settingsSectionDiagnostics') }}</div>
      <div class="settings-grid">
        <SettingItem
          :setting-key="k.DNSQuery"
          class="py-3"
        >
          <DnsQuery />
        </SettingItem>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { coreUpgradeAllowed } from '@/assembly/backend'
import { configs, updateConfigs } from '@/assembly/config'
import { isCoreUpdateAvailable, version, versionBadge } from '@/assembly/version'
import VersionLabel from '@/components/settings/VersionLabel.vue'
import SelectInput, { type SelectOption } from '@/components/common/SelectInput.vue'
import BackendPortsGrid from '@/components/settings/backend/BackendPortsGrid.vue'
import BackendSwitch from '@/components/settings/backend/BackendSwitch.vue'
import DnsQuery from '@/components/settings/backend/DnsQuery.vue'
import SettingItem from '@/components/settings/SettingItem.vue'
import { backendActions } from '@/helper/backend-actions'
import { useIsSettingVisible } from '@/composables/use-setting-visibility'
import { isSettingVisible } from '@/helper/settings'
import { BACKEND_ITEM_KEYS } from '@/config/settings-items'
import { TUN_STACK } from '@/constant'
import { notifyRequestError } from '@/helper/request-error'
import { autoUpgradeCore, checkUpgradeCore } from '@/store/settings'
import { computed } from 'vue'

const k = BACKEND_ITEM_KEYS

const isVisibleVersion = useIsSettingVisible(k.coreVersion)
const isVisibleBackendSwitch = useIsSettingVisible(k.backend)
const isVisiblePorts = useIsSettingVisible(k.ports)
const isVisibleTunMode = useIsSettingVisible(k.tunMode)
const isVisibleTunStack = useIsSettingVisible(k.tunStack)
const isVisibleAllowLan = useIsSettingVisible(k.allowLan)
const isVisibleCheckUpgrade = useIsSettingVisible(k.checkCoreUpgrade)
const isVisibleAutoUpgrade = useIsSettingVisible(k.autoUpgradeCore)
const isVisibleDnsQuery = useIsSettingVisible(k.DNSQuery)

const hasVisibleActions = computed(
  () =>
    isVisibleVersion.value || backendActions.value.some((action) => isSettingVisible(action.key)),
)
const hasVisibleNetworkSettings = computed(
  () =>
    isVisiblePorts.value ||
    isVisibleTunMode.value ||
    isVisibleTunStack.value ||
    isVisibleAllowLan.value,
)
const hasVisibleUpgradeSettings = computed(
  () => isVisibleCheckUpgrade.value || isVisibleAutoUpgrade.value,
)
const hasVisibleItems = computed(
  () =>
    isVisibleBackendSwitch.value ||
    hasVisibleActions.value ||
    hasVisibleNetworkSettings.value ||
    hasVisibleUpgradeSettings.value ||
    isVisibleDnsQuery.value,
)

const handlerCheckUpgradeCoreChange = () => {
  if (!checkUpgradeCore.value) {
    autoUpgradeCore.value = false
    isCoreUpdateAvailable.value = false
  }
}
const changeToggle = async (key: 'tun' | 'allow-lan', event: Event) => {
  const input = event.target as HTMLInputElement
  const value = key === 'tun' ? { enable: input.checked } : input.checked
  await updateConfigs({ [key]: value }).catch(notifyRequestError)
  input.checked = key === 'tun' ? !!configs.value.tun?.enable : configs.value['allow-lan']
}
const tunStackOptions = computed<SelectOption<string>[]>(() => {
  const options: SelectOption<string>[] = Object.values(TUN_STACK).map((value) => ({
    value,
    label: value,
  }))
  const current = configs.value?.tun?.stack

  if (current && !options.some((option) => option.value === current)) {
    options.unshift({ value: current, label: current })
  }

  return options
})
const changeStack = (stack: string) => {
  updateConfigs({ tun: { stack } }).catch(notifyRequestError)
}
</script>
