import { activeBackend } from '@/store/setup'
import { computed, ref } from 'vue'

export enum Core {
  Mihomo = 'mihomo',
  Unknown = 'unknown',
}

export const core = ref<Core>(Core.Unknown)

export const resetCore = () => {
  core.value = Core.Unknown
}

export type Cap =
  | 'coreUpgrade'
  | 'coreRestart'
  | 'dashboardUpgrade'
  | 'reloadConfigs'
  | 'updateConfigs'
  | 'updateGeoDatabase'
  | 'syncSettings'
  | 'independentLatency'
  | 'coreUpdateCheck'
  | 'configPatch'
  | 'silentLogLevel'
  | 'latencyTest'
  | 'proxyProviderUpdate'
  | 'proxyProviderHealthCheck'
  | 'ruleProviders'
  | 'flushDNSCache'
  | 'flushFakeIP'
  | 'dnsQuery'
  | 'connectionsClose'
  | 'customTestUrl'
  | 'nodeLatencyTest'

type Caps = Partial<Record<Cap, boolean>>

const clashCaps = computed<Caps>(() => {
  const mihomo = core.value === Core.Mihomo

  return {
    coreUpgrade: mihomo,
    coreRestart: mihomo,
    dashboardUpgrade: mihomo,
    reloadConfigs: mihomo,
    updateConfigs: mihomo,
    updateGeoDatabase: mihomo,
    syncSettings: mihomo,
    independentLatency: mihomo,
    coreUpdateCheck: mihomo,
    configPatch: mihomo,

    silentLogLevel: mihomo,

    latencyTest: true,
    proxyProviderUpdate: true,
    proxyProviderHealthCheck: true,
    ruleProviders: true,
    flushDNSCache: true,
    flushFakeIP: true,
    dnsQuery: true,
    connectionsClose: true,
    customTestUrl: true,
    nodeLatencyTest: true,
  }
})

export const can = (cap: Cap): boolean => {
  if (!activeBackend.value) return false

  return clashCaps.value[cap] === true
}

export const coreUpgradeAllowed = computed(
  () =>
    can('coreUpgrade') &&
    !activeBackend.value?.disableUpgradeCore &&
    activeBackend.value?.allowCoreUpgrade === true,
)
