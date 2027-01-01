import { can } from '@/assembly/backend'
import { configs } from '@/assembly/config'
import { version } from '@/assembly/version'
import {
  BACKEND_ITEM_KEYS as backend,
  CONNECTIONS_ITEM_KEYS as connections,
  GENERAL_ITEM_KEYS as general,
  OVERVIEW_ITEM_KEYS as overview,
  PROXIES_ITEM_KEYS as proxies,
} from '@/config/settings-items'
import { isSettingVisible } from '@/helper/settings'
import { isMiddleScreen } from '@/helper/utils'
import {
  autoDisconnectIdleUDP,
  checkUpgradeCore,
  customBackgroundURL,
  independentLatencyTest,
  isConnectionCard,
  splitOverviewPage,
  swipeInPages,
} from '@/store/settings'
import { activeBackend } from '@/store/setup'
import { computed, unref, type MaybeRef } from 'vue'

const network = () => can('configPatch') && !!configs.value
const tun = () => network() && !!configs.value.tun && !activeBackend.value?.disableTunMode
const upgrades = () => network() && !activeBackend.value?.disableUpgradeCore
const dashboardUpgrade = () => can('dashboardUpgrade')
const customTestUrl = () => can('customTestUrl')
const background = () => !!customBackgroundURL.value
const mobile = () => isMiddleScreen.value
const desktop = () => !mobile()
const table = () => !isConnectionCard.value

// Search and settings rows share these conditions even before the page mounts.
const availability: Record<string, () => boolean> = {
  [backend.coreVersion]: () => !!version.value,
  [backend.ports]: network,
  [backend.allowLan]: network,
  [backend.tunMode]: tun,
  [backend.tunStack]: () => tun() && !!configs.value.tun?.stack,
  [backend.checkCoreUpgrade]: upgrades,
  [backend.autoUpgradeCore]: () => upgrades() && checkUpgradeCore.value,
  [backend.DNSQuery]: () => can('dnsQuery'),
  [`${general.actions}.upgradeDashboard`]: dashboardUpgrade,
  [general.autoUpgradeDashboard]: dashboardUpgrade,
  [general.autoDisconnectIdleUDPTime]: () => autoDisconnectIdleUDP.value,
  [general.autoSwitchTheme]: () => !splitOverviewPage.value,
  [general.transparent]: background,
  [general.blurIntensity]: background,
  [general.scrollAnimationEffect]: mobile,
  [general.swipeInPages]: mobile,
  [general.swipeInTabs]: () => mobile() && swipeInPages.value,
  [general.disablePullToRefresh]: mobile,
  [general.keyboardShortcuts]: desktop,
  [overview.overviewCardSettings]: () => splitOverviewPage.value,
  [overview.showStatisticsWhenSidebarCollapsed]: desktop,
  [overview.numberOfChartsInSidebar]: desktop,
  [proxies.speedtestMode]: customTestUrl,
  [proxies.speedtestUrl]: customTestUrl,
  [proxies.speedtestTimeout]: customTestUrl,
  [proxies.groupTestUrls]: () => independentLatencyTest.value,
  [connections.tableWidthMode]: table,
  [connections.tableSize]: table,
}

export const isSettingAvailable = (key: string) => availability[key]?.() ?? true

export function useIsSettingVisible(key: MaybeRef<string>, anchor?: MaybeRef<string | undefined>) {
  return computed(
    () => isSettingVisible(unref(key)) && isSettingAvailable(unref(anchor) ?? unref(key)),
  )
}
