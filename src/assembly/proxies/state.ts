import { can } from '@/assembly/backend'
import { NOT_CONNECTED, PROXY_TYPE, TEST_URL } from '@/constant'
import { groupTestUrls, independentLatencyTest, speedtestUrl } from '@/store/settings'
import type { Proxy, ProxyProvider } from '@/types'
import { last } from 'lodash'
import {
  computed,
  effectScope,
  ref,
  shallowReactive,
  toValue,
  watchPostEffect,
  type ComputedRef,
  type MaybeRefOrGetter,
} from 'vue'

export const proxyGroupList = ref<string[]>([])
export const proxyMap = ref<Record<string, Proxy>>({})
export const IPv6Map = ref<Record<string, boolean>>({})
export const proxyProviederList = ref<ProxyProvider[]>([])

export type LatencyMap = Map<string, number>

export const speedtestUrlWithDefault = computed(() => {
  return speedtestUrl.value || TEST_URL
})

export const getTestUrl = (groupName?: string) => {
  if (!groupName || !independentLatencyTest.value) {
    return speedtestUrlWithDefault.value
  }

  const groupTestUrl = groupTestUrls.value.find((item) => item.name === groupName)

  if (groupTestUrl) {
    return groupTestUrl.url
  }

  const proxyNode =
    proxyMap.value[groupName] || proxyProviederList.value.find((p) => p.name === groupName)

  return proxyNode?.testUrl || speedtestUrlWithDefault.value
}

export const getLatencyFromHistory = (history?: Proxy['history']) => {
  return last(history)?.delay ?? NOT_CONNECTED
}

type Result = { delay?: number; failure?: 'timeout' | 'failed'; at: number }
// Track each node once, even when looking up URLs that have never been tested.
const results = shallowReactive(new Map<string, Map<string, Result>>())
const latest = new Map<string, symbol>()
const latencyMapCache = new Map<string, ComputedRef<LatencyMap>>()
const latencyScope = effectScope(true)

const latencyMapKey = (url: string, provider?: string) => JSON.stringify([url, provider])

// Drop only the lookup tables. Measurements keep their own lifetime and identity.
watchPostEffect(() => {
  const url = speedtestUrlWithDefault.value
  const active = new Set([latencyMapKey(url)])
  for (const { name } of proxyProviederList.value) {
    active.add(latencyMapKey(url, name))
  }
  if (independentLatencyTest.value) {
    for (const name of proxyGroupList.value) active.add(latencyMapKey(getTestUrl(name)))
  }
  for (const key of latencyMapCache.keys()) {
    if (!active.has(key)) latencyMapCache.delete(key)
  }
})

export const providerNodes = computed(
  () =>
    new Map(
      proxyProviederList.value.map((provider) => [
        provider.name,
        new Map(provider.proxies.map((node) => [node.name, node])),
      ]),
    ),
)
export const nodeFor = (name: string, provider?: string) =>
  provider ? providerNodes.value.get(provider)?.get(name) : proxyMap.value[name]
export const identity = (name: string, provider?: string) =>
  JSON.stringify([provider ?? getProviderNameByProxy(name), name])
const measurementFor = (name: string, url: string, provider?: string) =>
  results.get(identity(name, provider))?.get(url)
export const resetLatency = () => {
  results.clear()
  latest.clear()
  latencyMapCache.clear()
  IPv6Map.value = {}
}
export const pruneLatency = () => {
  // Allow subsequent automatic health checks to take over on later snapshots.
  const cutoff = Date.now() - 60000
  for (const [id, entries] of results) {
    const current = [...entries].filter(([, result]) => result.at >= cutoff)
    if (!current.length) results.delete(id)
    else if (current.length !== entries.size) results.set(id, new Map(current))
  }
}
export const beginTest = (name: string, url: string, provider?: string) => {
  const id = identity(name, provider)
  const key = JSON.stringify([id, url])
  const token = Symbol()
  latest.set(key, token)
  const current = () => latest.get(key) === token
  const finish = (result: Omit<Result, 'at'>) => {
    if (!current()) return
    latest.delete(key)
    const entries = new Map(results.get(id))
    results.set(id, entries.set(url, { ...result, at: Date.now() }))
  }
  return { current, finish }
}
const target = (name: string, provider?: string) =>
  provider || independentLatencyTest.value ? name : getNowProxyNodeName(name)
const readHistory = (name: string, url: string, provider?: string) => {
  const node = nodeFor(name, provider)
  const extra = node?.extra
  // Avoid tracking a missing property for every node and URL.
  const history = extra && Object.hasOwn(extra, url) ? extra[url]?.history : undefined
  if (history?.length) return history
  if (extra && independentLatencyTest.value && can('independentLatency')) return history ?? []
  return node?.history ?? []
}
export const getHistoryByName = (name: string, group?: string, provider?: string) =>
  readHistory(target(name, provider), getTestUrl(group), provider)
export const getFailure = (name: string, group?: string, provider?: string) => {
  const measurement = measurementFor(target(name, provider), getTestUrl(group), provider)
  if (measurement) return measurement.failure
  return last(getHistoryByName(name, group, provider))?.delay === 0 ? 'failed' : undefined
}
const getLatencyMap = (url: string, provider?: string) => {
  const key = latencyMapKey(url, provider)
  let map = latencyMapCache.get(key)
  if (!map) {
    map = latencyScope.run(() =>
      computed(() => {
        const result: LatencyMap = new Map()
        const names = provider
          ? (providerNodes.value.get(provider)?.keys() ?? [])
          : Object.keys(proxyMap.value)
        for (const name of names) {
          const node = target(name, provider)
          const measured = measurementFor(node, url, provider)
          result.set(
            name,
            measured
              ? (measured.delay ?? NOT_CONNECTED)
              : getLatencyFromHistory(readHistory(node, url, provider)),
          )
        }
        return result
      }),
    )!
    latencyMapCache.set(key, map)
  }
  return map
}
export const latencyMapOf = (group?: MaybeRefOrGetter<string | undefined>, provider?: string) =>
  computed(() => getLatencyMap(getTestUrl(toValue(group)), provider).value)
export const getLatencyByName = (name: string, group?: string, provider?: string) =>
  getLatencyMap(getTestUrl(group), provider).value.get(name) ?? NOT_CONNECTED
export const getIPv6ByName = (name: string, provider?: string) =>
  IPv6Map.value[identity(provider ? name : getNowProxyNodeName(name), provider)]

export const getNowProxyNodeName = (name: string) => {
  let node = proxyMap.value[name]

  if (!name || !node) {
    return name
  }

  if (!node.now) return node.name
  const seen = new Set<string>()
  while (node.now && node.now !== node.name && !seen.has(node.name)) {
    seen.add(node.name)
    const nextNode = proxyMap.value[node.now]

    if (!nextNode) {
      return node.name
    }

    node = nextNode
  }

  return node.name
}

export const getProxyGroupChains = (name: string) => {
  let proxyNode = proxyMap.value[name]

  if (!proxyNode) {
    return []
  }

  const result = [name]

  while (
    proxyNode.now &&
    !result.includes(proxyNode.now) &&
    proxyGroupList.value.includes(proxyNode.now)
  ) {
    result.push(proxyNode.now)
    proxyNode = proxyMap.value[proxyNode.now]
  }
  return result
}

export const hasSmartGroup = computed(() => {
  return Object.values(proxyMap.value).some(
    (proxy) => proxy.type.toLowerCase() === PROXY_TYPE.Smart,
  )
})

const untestableProxyTypes = new Set([PROXY_TYPE.Reject, PROXY_TYPE.RejectDrop, PROXY_TYPE.Block])

export const isLatencyTestable = (name: string) => {
  const type = proxyMap.value[name]?.type.toLowerCase() as PROXY_TYPE | undefined

  return !type || !untestableProxyTypes.has(type)
}

export const getProviderNameByProxy = (proxyName: string) => {
  const hinted = proxyMap.value[proxyName]?.['provider-name']

  if (hinted) {
    return providerNodes.value.has(hinted) ? hinted : ''
  }

  return ''
}
