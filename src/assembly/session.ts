import { streamFailure } from '@/api/clash'
import { dismissBackendProgress } from '@/helper/notification'
import { notifyRequestError } from '@/helper/request-error'
import { i18n } from '@/i18n'
import { activeBackend, backendSession, backendSignal, beginBackendSession } from '@/store/setup'
import { watch } from 'vue'
import { configs, defaultConfig, fetchConfigs } from './config'
import { initConnections, stopConnections } from './connections'
import { initLogs, stopLogs } from './logs'
import { initSatistic, stopSatistic } from './overview'
import { probeBackend } from './probe'
import {
  fetchProxies,
  proxyGroupList,
  proxyMap,
  proxyProviederList,
  resetLatency,
  resetSmartWeights,
} from './proxies'
import { fetchRules, ruleProviderList, rules } from './rules'
import { backendProbe, probeActiveBackend } from './version'

export const startBackendSession = async () => {
  const session = beginBackendSession()
  dismissBackendProgress()
  resetLatency()
  resetSmartWeights()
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

  const sync = () => {
    if (session !== backendSession) return
    for (const load of [fetchConfigs, fetchProxies, fetchRules]) {
      load().catch((error) => {
        if (session === backendSession) notifyRequestError(error)
      })
    }
  }
  sync()
  initConnections(async () => {
    if (session !== backendSession) return
    await probeActiveBackend(false)
    sync()
  }, backendProbe.value?.status === 'failed')
  initLogs()
  initSatistic()
}

let checking: AbortSignal | undefined
watch(
  streamFailure,
  async () => {
    const backend = activeBackend.value
    const signal = backendSignal.value
    if (!backend || checking === signal) return
    const previous = backendProbe.value
    checking = signal
    const result = await probeBackend(backend, 5000, signal)
    if (checking === signal) checking = undefined
    if (
      !result.ok &&
      !signal.aborted &&
      backend === activeBackend.value &&
      previous === backendProbe.value
    )
      backendProbe.value = {
        uuid: backend.uuid,
        status: 'failed',
        latency: 0,
        message: i18n.global.t('backendUnreachable'),
      }
  },
  { flush: 'sync' },
)

watch(activeBackend, startBackendSession, { immediate: true, flush: 'sync' })
