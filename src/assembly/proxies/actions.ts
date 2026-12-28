import { activeConnections, connectionAccessor, disconnectById } from '@/assembly/connections'
import { driver } from '@/assembly/driver'
import { GLOBAL, IPV6_TEST_URL, NOT_CONNECTED, PROXY_TYPE } from '@/constant'
import { notifyRequestError } from '@/helper/request-error'
import { automaticDisconnection, iconReflectList, IPv6test } from '@/store/settings'
import { backendSession } from '@/store/setup'

import type { Proxy } from '@/types'
import { last } from 'lodash'
import { initSmartWeights, resetSmartWeights } from './smart'
import {
  identity,
  IPv6Map,
  proxyGroupList,
  proxyMap,
  proxyProviederList,
  pruneLatency,
} from './state'

const getIPv6FromExtra = (proxy: Proxy) => {
  const ipv6History = proxy.extra?.[IPV6_TEST_URL]?.history

  return (last(ipv6History)?.delay ?? NOT_CONNECTED) > NOT_CONNECTED
}

let requestId = 0

export const fetchProxies = async () => {
  const session = backendSession
  const id = ++requestId

  const { proxies, providers } = await driver().proxies.fetch()

  if (session !== backendSession || id !== requestId) {
    return
  }

  pruneLatency()
  const sortIndex = new Map<string, number>()
  proxies[GLOBAL]?.all?.forEach((name, index) => {
    if (!sortIndex.has(name)) sortIndex.set(name, index)
  })
  const allProviderProxies: Record<string, Proxy> = {}

  for (const provider of providers) {
    for (const proxy of provider.proxies) {
      proxy['provider-name'] ||= provider.name
      allProviderProxies[proxy.name] = proxy
    }
  }

  proxyMap.value = {
    ...allProviderProxies,
    ...proxies,
  }
  proxyGroupList.value = Object.values(proxies)
    .filter((proxy) => proxy.all?.length && proxy.name !== GLOBAL)
    .sort((prev, next) => {
      const prevIndex = sortIndex.get(prev.name) ?? -1
      const nextIndex = sortIndex.get(next.name) ?? -1

      if (prevIndex === -1 && nextIndex === -1) {
        return 0
      }
      if (prevIndex === -1) {
        return 1
      }
      if (nextIndex === -1) {
        return -1
      }
      return prevIndex - nextIndex
    })
    .map((proxy) => proxy.name)

  proxyProviederList.value = providers

  let includesSmartGroup = false

  Object.entries(proxyMap.value).forEach(([name, proxy]) => {
    const iconReflect = iconReflectList.value.find((icon) => icon.name === name)

    if (iconReflect) {
      proxyMap.value[name].icon = iconReflect.icon
    }
    if (IPv6test.value && proxy.extra?.[IPV6_TEST_URL]?.history?.length) {
      IPv6Map.value[identity(name)] ??= getIPv6FromExtra(proxy)
    }

    if (proxy.type.toLowerCase() === PROXY_TYPE.Smart) {
      includesSmartGroup = true
    }
  })

  if (includesSmartGroup) {
    initSmartWeights()
  } else resetSmartWeights()
}

export const handlerProxySelect = async (proxyGroupName: string, proxyName: string) => {
  const session = backendSession
  try {
    const proxyGroup = proxyMap.value[proxyGroupName]

    if (proxyGroup.type.toLowerCase() === PROXY_TYPE.LoadBalance) return
    if (proxyGroup.now === proxyName) {
      await fetchProxies()
      if (session !== backendSession || proxyMap.value[proxyGroupName]?.now === proxyName) return
    }

    await driver().proxies.select(proxyGroupName, proxyName)
    if (session !== backendSession || !proxyMap.value[proxyGroupName]) return
    proxyMap.value[proxyGroupName].now = proxyName

    if (automaticDisconnection.value) {
      activeConnections.value
        .filter((c) => connectionAccessor().chains(c).includes(proxyGroupName))
        .forEach((c) => disconnectById(c.id).catch(() => {}))
    }
    fetchProxies().catch(notifyRequestError)
  } catch (e) {
    notifyRequestError(e)
  }
}

export const updateProxyProvider = (name: string) => driver().proxies.updateProvider(name)

export const proxyProviderHealthCheck = (name: string) => driver().proxies.healthCheckProvider(name)

export const fetchSmartWeights = () => driver().proxies.fetchSmartWeights()

export const flushSmartGroupWeights = () => driver().proxies.flushSmartWeights()
