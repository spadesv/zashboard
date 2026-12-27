import { notifyRequestError } from '@/helper/request-error'
import { activeBackend, backendSession, beginBackendSession } from '@/store/setup'
import { watch } from 'vue'
import { configs, defaultConfig, fetchConfigs } from './config'
import { initConnections, stopConnections } from './connections'
import { initLogs, stopLogs } from './logs'
import { initSatistic, stopSatistic } from './overview'
import { fetchProxies, proxyGroupList, proxyMap, proxyProviederList } from './proxies'
import { fetchRules, ruleProviderList, rules } from './rules'
import { probeActiveBackend } from './version'

export const startBackendSession = async () => {
  const session = beginBackendSession()
  stopConnections()
  stopLogs()
  stopSatistic()

  configs.value = { ...defaultConfig, tun: { ...defaultConfig.tun } }
  proxyMap.value = {}
  proxyGroupList.value = []
  proxyProviederList.value = []
  rules.value = []
  ruleProviderList.value = []
  if (!activeBackend.value) {
    probeActiveBackend()
    return
  }

  await probeActiveBackend()
  if (session !== backendSession || !activeBackend.value) return

  for (const load of [fetchConfigs, fetchProxies, fetchRules]) {
    load().catch((error) => {
      if (session === backendSession) notifyRequestError(error)
    })
  }
  initConnections()
  initLogs()
  initSatistic()
}

watch(activeBackend, startBackendSession, { immediate: true })
