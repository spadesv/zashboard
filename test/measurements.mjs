// Exercise module-level races in a browser without exposing test hooks in production.
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { waitFor } from './lib/cdp.mjs'
import { startHarness } from './lib/harness.mjs'
const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false } })
await server.listen()
const h = await startHarness({
  groups: 2,
  nodes: 4,
  connections: 2,
  appUrl: server.resolvedUrls.local[0].replace(/\/$/, ''),
})
try {
  const page = await h.openProxiesPage()
  // Page.reload resolves before the old document has necessarily gone away.
  assert.notEqual(
    await waitFor(() =>
      page
        .evaluate(
          "performance.getEntriesByType('navigation')[0]?.type==='reload' && document.readyState==='complete'",
        )
        .catch(() => false),
    ),
    null,
  )
  assert.notEqual(await page.waitForCards(1), null)
  const checkPermission = async () => {
    const { activeBackend } = await import('/src/store/setup.ts')
    const { upgradeCore } = await import('/src/assembly/version.ts')
    const { upgradeCoreAPI } = await import('/src/api/clash.ts')
    const backend = activeBackend.value
    const results = []
    for (const [allow, disabled] of [
      [undefined, false],
      [false, false],
      ['true', false],
      [true, true],
      [true, false],
    ]) {
      backend.allowCoreUpgrade = allow
      backend.disableUpgradeCore = disabled
      for (const upgrade of [upgradeCore, upgradeCoreAPI]) {
        for (const channel of ['auto', 'alpha', 'release']) {
          try {
            await upgrade(channel)
            results.push(true)
          } catch {
            results.push(false)
          }
        }
      }
    }
    return results
  }
  const permissions = await page.evaluate(`(${checkPermission.toString()})()`)
  assert.deepEqual(permissions, [...Array(24).fill(false), ...Array(6).fill(true)])
  assert.equal(h.mock.counters.upgrades, 6)

  const measure = async () => {
    const p = await import('/src/assembly/proxies/index.ts')
    const { driver } = await import('/src/assembly/driver/index.ts')
    const { buildEarthRoutes } = await import('/src/components/overview/earth/routes.ts')
    const { speedtestMode, speedtestUrl } = await import('/src/store/settings.ts')
    const { configs } = await import('/src/assembly/config.ts')
    const { activeBackend } = await import('/src/store/setup.ts')
    const { upgradeUI, upgradeCore } = await import('/src/assembly/version.ts')
    const { startBackendSession } = await import('/src/assembly/session.ts')
    const { IPv6test } = await import('/src/store/settings.ts')
    const api = driver().proxies
    const name = p.proxyMap.value['Group-000'].all[0]
    const provider = p.getProviderNameByProxy(name)
    let release
    api.testProviderNode = () => new Promise((r) => (release = r))
    const old = p.proxyLatencyTest(name)
    api.testProviderNode = async () => 525
    await p.proxyLatencyTest(name)
    release(111)
    await old
    const latest = p.getLatencyByName(name)
    const other = p.proxyProviederList.value.find((x) => x.name !== provider)
    const fetch = api.fetch
    api.fetch = async () => {
      const data = await fetch()
      data.providers
        .find((x) => x.name === other.name)
        .proxies.push({ ...data.proxies[name], 'provider-name': other.name })
      return data
    }
    await p.fetchProxies()
    api.testProviderNode = async (source) => (source === other.name ? 303 : 909)
    await p.proxyLatencyTest(name, undefined, undefined, other.name)
    const duplicate = [provider, other.name].map((x) => p.getLatencyByName(name, undefined, x))
    speedtestMode.value = 'core'
    api.testGroup = async () => ({ [name]: 412 })
    await p.proxyGroupLatencyTest('Group-000')
    const group = p.getLatencyByName(name, 'Group-000')
    speedtestUrl.value = 'https://other.invalid'
    const changed = p.getLatencyByName(name) !== 412
    api.testProviderNode = async () => {
      throw { isAxiosError: true, response: { status: 504 } }
    }
    await p.proxyLatencyTest(name)
    const timeout = p.getFailure(name)
    api.testProviderNode = async () => {
      throw Error('offline')
    }
    await p.proxyLatencyTest(name)
    const failed = p.getFailure(name)
    const conn = (chain, ip = '1.1.1.1', host = '') => ({
      chains: [chain],
      metadata: { destinationIP: ip, host },
      uploadSpeed: 3,
      downloadSpeed: 5,
      download: 7,
    })
    const { routes } = await buildEarthRoutes(
      [
        conn('DIRECT'),
        conn('DIRECT'),
        conn(name),
        conn(name, '192.168.1.1'),
        conn(name, '198.18.0.1', 'test.invalid'),
        conn(name, '', 'missing.invalid'),
      ],
      '8.8.8.8',
      'en',
      async (ips) => Object.fromEntries(ips.map((ip) => [ip, { latitude: 1, longitude: 2, ip }])),
      null,
      async () => ({ 'test.invalid': '1.1.1.1' }),
    )
    let upgrades = 0
    driver().system.upgradeUI = driver().system.upgradeCore = async () => {
      upgrades++
    }
    activeBackend.value.disableUpgradeCore = true
    try {
      await upgradeCore('release')
    } catch {}
    configs.value['external-ui-url'] = 'https://other.invalid/dist.zip'
    await upgradeUI()
    delete configs.value['external-ui-url']
    await upgradeUI(true)
    const pending = upgradeUI()
    let finishIPv6, finishSmart
    let calls = 0
    IPv6test.value = true
    api.testProviderNode = () => {
      calls++
      return new Promise((resolve) => (finishIPv6 = resolve))
    }
    api.fetchSmartWeights = () => new Promise((resolve) => (finishSmart = resolve))
    const inFlight = p.proxyLatencyTest(name)
    const weights = p.initSmartWeights()
    const restart = startBackendSession()
    finishIPv6(151)
    finishSmart({ old: [{ Name: 'stale', Rank: '1' }] })
    await Promise.all([inFlight, weights, restart, pending])
    const staleIPv6 = Object.keys(p.IPv6Map.value)
    const staleWeights = Object.keys(p.smartWeightsMap.value)
    return {
      upgrades,
      calls,
      staleIPv6,
      staleWeights,
      latest,
      duplicate,
      group,
      changed,
      timeout,
      failed,
      paths: routes.map((r) => [r.direct, r.connections, r.upload, r.download]),
    }
  }
  const result = await page.evaluate(`(${measure.toString()})()`)
  console.log(result)
  assert.deepEqual(result, {
    upgrades: 0,
    calls: 1,
    staleIPv6: [],
    staleWeights: [],
    latest: 525,
    duplicate: [525, 303],
    group: 412,
    changed: true,
    timeout: 'timeout',
    failed: 'failed',
    paths: [
      [true, 2, 6, 10],
      [false, 2, 6, 10],
    ],
  })
} finally {
  await h.close()
  await server.close()
}
