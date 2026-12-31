import { coreUpgradeAllowed } from '@/assembly/backend'
import type { ProbeResult } from '@/helper/connectivity'
import { dismissNotification, showNotification } from '@/helper/notification'
import { getUrlFromBackend } from '@/helper/utils'
import { i18n } from '@/i18n'
import { activeBackend, backendSignal } from '@/store/setup'
import type {
  Backend,
  BackendVersionInfo,
  Config,
  DNSQuery,
  NodeRank,
  Proxy,
  ProxyProvider,
  Rule,
  RuleProvider,
} from '@/types'
import axios from 'axios'
import { debounce } from 'lodash'
import ReconnectingWebSocket from 'reconnectingwebsocket'
import { shallowRef } from 'vue'
import './http'

export const fetchClashVersion = () => axios.get<BackendVersionInfo>('/version')

export const fetchProxiesAPI = () => {
  return axios.get<{ proxies: Record<string, Proxy> }>('/proxies')
}

export const selectProxyAPI = (proxyGroup: string, name: string) => {
  return axios.put(`/proxies/${encodeURIComponent(proxyGroup)}`, { name })
}

export const deleteFixedProxyAPI = (proxyGroup: string) => {
  return axios.delete(`/proxies/${encodeURIComponent(proxyGroup)}`)
}

export const fetchProxyLatencyAPI = (proxyName: string, url: string, timeout: number) => {
  return axios.get<{ delay: number }>(`/proxies/${encodeURIComponent(proxyName)}/delay`, {
    params: {
      url,
      timeout,
    },
  })
}

export const fetchProxyProviderLatencyAPI = (
  providerName: string,
  proxyName: string,
  url: string,
  timeout: number,
) => {
  return axios.get<{ delay: number }>(
    `/providers/proxies/${encodeURIComponent(providerName)}/${encodeURIComponent(proxyName)}/healthcheck`,
    {
      params: {
        url,
        timeout,
      },
    },
  )
}

export const fetchProxyGroupLatencyAPI = (proxyName: string, url: string, timeout: number) => {
  return axios.get<Record<string, number>>(`/group/${encodeURIComponent(proxyName)}/delay`, {
    params: {
      url,
      timeout,
    },
  })
}

export const fetchProxyProviderAPI = () => {
  return axios.get<{ providers: Record<string, ProxyProvider> }>('/providers/proxies', {
    timeout: 10000,
  })
}

export const updateProxyProviderAPI = (name: string) => {
  return axios.put(`/providers/proxies/${encodeURIComponent(name)}`)
}

export const proxyProviderHealthCheckAPI = (name: string) => {
  return axios.get<Record<string, number>>(
    `/providers/proxies/${encodeURIComponent(name)}/healthcheck`,
    {
      timeout: 15000,
    },
  )
}

export const fetchRulesAPI = () => {
  return axios.get<{ rules: Rule[] }>('/rules')
}

export const fetchRuleProvidersAPI = () => {
  return axios.get<{ providers: Record<string, RuleProvider> }>('/providers/rules', {
    timeout: 10000,
  })
}

export const updateRuleProviderAPI = (name: string) => {
  return axios.put(`/providers/rules/${encodeURIComponent(name)}`)
}

export const disconnectClashByIdAPI = (id: string) => {
  return axios.delete(`/connections/${encodeURIComponent(id)}`)
}

export const disconnectAllClashAPI = () => {
  return axios.delete('/connections')
}

export const getConfigsAPI = () => {
  return axios.get<Config>('/configs')
}

export const patchConfigsAPI = (configs: Record<string, string | boolean | object | number>) => {
  return axios.patch('/configs', configs)
}

export const flushFakeIPAPI = () => {
  return axios.post('/cache/fakeip/flush')
}

export const flushDNSCacheAPI = () => {
  return axios.post('/cache/dns/flush')
}

export const queryDNSAPI = (params: { name: string; type: string }) => {
  return axios.get<DNSQuery>('/dns/query', {
    params,
  })
}

export const streamFailure = shallowRef(0)
const maxReconnectAttempts = 12

export const createClashWebSocket = <T>(url: string, searchParams?: Record<string, string>) => {
  const backend = activeBackend.value!
  const signal = backendSignal.value
  const resurl = new URL(`${getUrlFromBackend(backend).replace('http', 'ws')}/${url}`)

  resurl.searchParams.append('token', backend.password || '')

  if (searchParams) {
    Object.entries(searchParams).forEach(([key, value]) => {
      resurl.searchParams.append(key, value)
    })
  }

  const data = shallowRef<T>()
  let websocket: ReconnectingWebSocket
  let timer: ReturnType<typeof setTimeout> | undefined
  let failures = 0
  let openedAt = 0
  let exhausted = false
  let disposed = false
  const toastKey = `stream-unavailable:${url}`
  const armTimeout = () => {
    if (url === 'logs') return // log streams can legitimately be quiet
    clearTimeout(timer)
    timer = setTimeout(() => {
      data.value = undefined
      buffered.cancel()
      websocket.refresh()
    }, 12000)
  }
  const messageHandler = ({ data: message }: { data: string }) => {
    if (disposed || signal.aborted || exhausted) return
    try {
      data.value = JSON.parse(message)
      failures = 0
      dismissNotification(toastKey)
      armTimeout()
    } catch {
      // Ignore malformed frames without dropping the stream.
    }
  }
  const buffered = debounce(messageHandler, 100, { maxWait: 500 })
  const stopSocket = () => {
    clearTimeout(timer)
    // A previously scheduled reconnect must never reopen this instance.
    websocket.onopen = websocket.onconnecting = () => {}
    websocket.open = () => {}
    websocket.onmessage = () => {}
    buffered.cancel()
    websocket.close()
  }
  const connect = () => {
    if (disposed || signal.aborted) return
    clearTimeout(timer)
    openedAt = 0
    exhausted = false
    // The library resets its retry count after a successful handshake. Keep
    // our own bound, and create a fresh instance only after exhaustion.
    websocket = new ReconnectingWebSocket(resurl.toString(), [], {
      timeoutInterval: 8000,
      maxReconnectAttempts,
    })
    websocket.onopen = () => {
      openedAt = Date.now()
      armTimeout()
      if (url === 'logs') dismissNotification(toastKey)
    }
    websocket.onconnecting = () => {
      clearTimeout(timer)
      buffered.cancel()
      data.value = undefined
      if (openedAt && Date.now() - openedAt > 30000) failures = 0
      openedAt = 0
      if (++failures > maxReconnectAttempts) {
        exhausted = true
        stopSocket()
        // Until a stream is healthy again, probe once per minute without a new retry burst.
        timer = setTimeout(onVisibility, 60_000)
        if (failures === maxReconnectAttempts + 1 && !signal.aborted) {
          if (url !== 'logs') streamFailure.value++
          showNotification({
            content: 'streamUnavailable',
            params: { stream: i18n.global.t(url === 'memory' ? 'memoryUsage' : url) },
            key: toastKey,
            type: 'alert-warning',
            timeout: 0,
          })
        }
      }
    }
    websocket.onmessage = url === 'logs' ? messageHandler : buffered
  }
  const recover = () => {
    if (exhausted && !disposed && !signal.aborted) connect()
  }
  const onVisibility = () => {
    if (!document.hidden) recover()
  }
  const close = () => {
    if (disposed) return
    disposed = true
    document.removeEventListener('visibilitychange', onVisibility)
    window.removeEventListener('online', recover)
    signal.removeEventListener('abort', close)
    stopSocket()
    dismissNotification(toastKey)
  }
  connect()
  document.addEventListener('visibilitychange', onVisibility)
  window.addEventListener('online', recover)
  signal.addEventListener('abort', close, { once: true })

  return {
    data,
    close,
  }
}

export const probeClashChannel = async (
  backend: Backend,
  timeout: number,
  signal?: AbortSignal,
): Promise<ProbeResult> => {
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), timeout)
  const onAbort = () => controller.abort()

  signal?.addEventListener('abort', onAbort, { once: true })

  const startAt = Date.now()
  const latency = () => Date.now() - startAt

  try {
    const res = await fetch(`${getUrlFromBackend(backend)}/version`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${backend.password}`,
      },
      signal: controller.signal,
    })

    if (res.ok) {
      const data = await res.json().catch((error) => {
        if (controller.signal.aborted) throw error
        return null
      })

      if (typeof data?.version === 'string' && data.version.length > 0) {
        return { ok: true, latency: latency() }
      }

      return {
        ok: false,
        latency: latency(),
        kind: 'http',
        message: 'Invalid Clash API version response',
      }
    }

    return {
      ok: false,
      latency: latency(),
      kind: res.status === 401 ? 'unauthorized' : 'http',
      message: `HTTP ${res.status}`,
    }
  } catch (e) {
    return {
      ok: false,
      latency: latency(),
      kind: controller.signal.aborted ? 'timeout' : 'network',
      message: e instanceof Error ? e.message : String(e),
    }
  } finally {
    clearTimeout(timeoutId)
    signal?.removeEventListener('abort', onAbort)
  }
}

export const toggleRuleDisabledAPI = (data: Record<number, boolean>) => {
  return axios.patch(`/rules/disable`, data)
}

export const reloadConfigsAPI = () => {
  return axios.put('/configs?reload=true', { path: '', payload: '' })
}

export const updateConfigsAPI = (
  config: { path?: string; payload?: string },
  force: boolean = false,
) => {
  return axios.put(`/configs${force ? '?force=true' : ''}`, {
    path: config.path || '',
    payload: config.payload || '',
  })
}

export const updateGeoDataAPI = () => {
  return axios.post('/configs/geo')
}

export const upgradeCoreAPI = (type: 'release' | 'alpha' | 'auto') => {
  if (!coreUpgradeAllowed.value) return Promise.reject(new Error('Core upgrades are disabled'))
  const url = type === 'auto' ? '/upgrade' : `/upgrade?channel=${type}`

  return axios.post(url)
}

export const restartCoreAPI = () => {
  return axios.post('/restart')
}

export const upgradeUIAPI = () => {
  return axios.post('/upgrade/ui')
}

export const getStorageAPI = () => {
  return axios.get<Record<string, unknown> | null>(`/storage/zashboard`, {
    params: { _: Date.now() },
  })
}

export const setStorageAPI = (value: Record<string, string>) => {
  return axios.put(`/storage/zashboard`, value)
}

export const deleteStorageAPI = () => {
  return axios.delete(`/storage/zashboard`)
}

export const fetchSmartWeightsAPI = () => {
  return axios.get<{
    message: string
    weights: Record<string, NodeRank[]>
  }>(`/group/weights`)
}

export const flushSmartGroupWeightsAPI = () => {
  return axios.post(`/cache/smart/flush`)
}

export const blockConnectionByIdAPI = (id: string) => {
  return axios.delete(`/connections/smart/${id}`)
}

export const toggleRuleDisabledRefindAPI = (uuid: string) => {
  return axios.put(`/rules/${encodeURIComponent(uuid)}`)
}
