import { can } from '@/assembly/backend'
import { driver } from '@/assembly/driver'
import { IPV6_TEST_URL, PROXY_TYPE, SPEEDTEST_MODE } from '@/constant'
import { isProxyGroup } from '@/helper'
import { showNotification } from '@/helper/notification'
import { notifyRequestError } from '@/helper/request-error'
import { normalizeSpeedtestTimeout } from '@/helper/speedtest-timeout'
import { i18n } from '@/i18n'
import { independentLatencyTest, IPv6test, speedtestMode, speedtestTimeout } from '@/store/settings'
import { backendSignal } from '@/store/setup'
import axios from 'axios'
import pLimit from 'p-limit'
import { fetchProxies } from './actions'
import {
  beginTest,
  getNowProxyNodeName,
  getProviderNameByProxy,
  getTestUrl,
  identity,
  IPv6Map,
  isLatencyTestable,
  providerNodes,
  proxyGroupList,
  proxyMap,
  speedtestUrlWithDefault,
} from './state'

const limiter = pLimit(5)
const tipKey = 'testLatencyOneByOneWithTip'
const label = (name: string, url: string) =>
  independentLatencyTest.value ? name + '\n@' + url : name
const valid = (delay: number) => Number.isFinite(delay) && delay > 0
const failure = (error: unknown) =>
  axios.isAxiosError(error) &&
  (error.response?.status === 504 || error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT')
    ? 'timeout'
    : 'failed'

// Reserve identity before entering the queue. A later click supersedes queued and in-flight results.
const prepare = (name: string, url: string, provider?: string) => {
  const now = provider ? name : getNowProxyNodeName(name)
  const target = independentLatencyTest.value ? name : now
  const source = provider ?? getProviderNameByProxy(target)
  const test = beginTest(target, url, source)
  const ipv6Source = now === target ? source : getProviderNameByProxy(now)
  return { name, now, target, source, ipv6Source, ipv6Key: identity(now, ipv6Source), ...test }
}
type Test = ReturnType<typeof prepare>
const single = async (test: Test, url: string, timeout: number) => {
  const { now, target, source, current, finish } = test
  const request = (node: string, provider: string, url: string, timeout: number) =>
    provider
      ? driver().proxies.testProviderNode(provider, node, url, timeout)
      : driver().proxies.testNode(node, url, timeout)
  if (!current()) return
  if (IPv6test.value) {
    const ipv6 = await request(now, test.ipv6Source, IPV6_TEST_URL, 2000).then(valid, () => false)
    if (!current()) return
    IPv6Map.value[test.ipv6Key] = ipv6
  }
  try {
    const delay = await request(target, source, url, timeout)
    if (!current()) return
    if (!valid(delay)) throw new Error('Invalid delay')
    finish({ delay })
    return true
  } catch (error) {
    if (!current()) return
    finish({ failure: failure(error) })
    return false
  }
}
const refresh = () => fetchProxies().catch(notifyRequestError)
export const proxyLatencyTest = async (
  name: string,
  url = speedtestUrlWithDefault.value,
  timeout = speedtestTimeout.value,
  provider?: string,
) => {
  if (!can('latencyTest')) return
  const signal = backendSignal.value
  const ok = await single(prepare(name, url, provider), url, normalizeSpeedtestTimeout(timeout))
  if (signal.aborted || ok === undefined) return
  if (!ok)
    showNotification({
      content: 'testFailedTip',
      params: { name: label(name, url) },
      type: 'alert-error',
    })
  await refresh()
}

const report = (name: string, url: string, total: number, failed: number) => {
  showNotification({
    content: 'testFinishedResultTip',
    key: tipKey + name,
    params: {
      name: label(name, url),
      total: String(total),
      success: String(total - failed),
      failed: String(failed),
    },
    type: failed ? 'alert-warning' : 'alert-success',
  })
}
const batch = async (name: string, tests: Test[], url: string) => {
  const signal = backendSignal.value
  let done = 0,
    failed = 0,
    skipped = 0
  await Promise.all(
    tests.map((test) =>
      limiter(async () => {
        if (signal.aborted) return
        const ok = await single(test, url, Math.min(2000, speedtestTimeout.value))
        if (signal.aborted) return
        if (ok === undefined) {
          skipped++
          return
        }
        if (!ok) failed++
        done++
        showNotification({
          content: 'testFinishedTip',
          key: tipKey + name,
          params: { name: label(name, url), total: String(tests.length), number: String(done) },
          type: 'alert-info',
          timeout: 0,
        })
      }),
    ),
  )
  if (signal.aborted) return
  await refresh()
  if (!signal.aborted) report(name, url, tests.length - skipped, failed)
}
export const proxyGroupLatencyTest = async (name: string) => {
  if (!can('latencyTest')) return
  const signal = backendSignal.value
  const group = proxyMap.value[name]
  if (!group) return
  const all = (group.all ?? []).filter(isLatencyTestable)
  const url = getTestUrl(name)
  const tests = all.map((node) => prepare(node, url))
  if (
    speedtestMode.value === SPEEDTEST_MODE.DASHBOARD &&
    can('nodeLatencyTest') &&
    [PROXY_TYPE.Selector, PROXY_TYPE.LoadBalance, PROXY_TYPE.Smart].includes(
      group.type.toLowerCase() as PROXY_TYPE,
    )
  ) {
    if (group.fixed) driver().proxies.clearFixed(name).catch(notifyRequestError)
    return batch(name, tests, url)
  }
  const timeout = Math.max(5000, speedtestTimeout.value)
  const request = (address: string) => driver().proxies.testGroup(name, address, timeout)
  if (IPv6test.value) {
    const ipv6 = await request(IPV6_TEST_URL).catch(() => null)
    if (signal.aborted) return
    for (const test of tests)
      if (test.current()) IPv6Map.value[test.ipv6Key] = valid(ipv6?.[test.name] ?? 0)
  }
  try {
    const data = await request(url)
    if (signal.aborted) return
    let failed = 0
    for (const test of tests) {
      const delay = data[test.name]
      if (valid(delay)) test.finish({ delay })
      else {
        failed++
        test.finish({ failure: 'failed' })
      }
    }
    report(name, url, tests.length, failed)
  } catch (error) {
    if (signal.aborted) return
    for (const test of tests) test.finish({ failure: failure(error) })
    notifyRequestError(error)
  }
  await refresh()
}

export const allProxiesLatencyTest = async () => {
  if (!can('latencyTest')) return
  const signal = backendSignal.value
  if (independentLatencyTest.value || !can('nodeLatencyTest')) {
    const limit = pLimit(3)
    return Promise.all(
      proxyGroupList.value.map((name) =>
        limit(() => (signal.aborted ? undefined : proxyGroupLatencyTest(name))),
      ),
    )
  }
  const url = speedtestUrlWithDefault.value
  const tests: Test[] = []
  const seen = new Set<string>()
  const add = (name: string, provider?: string) => {
    const key = identity(name, provider)
    if (seen.has(key) || isProxyGroup(name) || !isLatencyTestable(name)) return
    seen.add(key)
    tests.push(prepare(name, url, provider))
  }
  for (const name of Object.keys(proxyMap.value)) add(name)
  for (const [provider, nodes] of providerNodes.value)
    for (const name of nodes.keys()) add(name, provider)
  return batch(i18n.global.t('all'), tests, url)
}
