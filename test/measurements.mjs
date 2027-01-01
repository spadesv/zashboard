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

  const cache = async () => {
    const p = await import('/src/assembly/proxies/index.ts')
    const s = await import('/src/store/settings.ts')
    const group = 'Group-000'
    const oldUrl = s.speedtestUrl.value
    const shared = p.latencyMapOf()
    const original = shared.value
    const separate = p.latencyMapOf(group)
    s.independentLatencyTest.value = true
    s.groupTestUrls.value = [{ name: group, url: 'https://group.invalid' }]
    const independent = separate.value
    for (let i = 0; i < 24; i++) {
      s.speedtestUrl.value = 'https://test.invalid/' + i
      await Promise.resolve()
      if (shared.value.size !== original.size || separate.value !== independent) return false
    }
    s.speedtestUrl.value = oldUrl
    const evicted = shared.value !== original
    s.groupTestUrls.value = []
    s.independentLatencyTest.value = false
    const providers = p.proxyProviederList.value
    const provider = providers[0]
    const bySource = p.latencyMapOf(undefined, provider.name)
    const size = bySource.value.size
    p.proxyProviederList.value = providers.slice(1)
    await Promise.resolve()
    const removed = !bySource.value.size
    p.proxyProviederList.value = providers
    return (
      evicted &&
      separate.value === shared.value &&
      removed &&
      size > 0 &&
      bySource.value.size === size
    )
  }
  assert.ok(await page.evaluate(`(${cache.toString()})()`), 'Release old maps and keep active ones')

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

  const imports = async () => {
    const s = await import('/src/helper/auto-import-settings.ts')
    const d = await import('/src/helper/confirm-dialog.ts')
    const waitForConfirmation = async () => {
      for (let i = 0; i < 100; i++) {
        if (d.confirmDialogState.value) return
        await new Promise((resolve) => setTimeout(resolve, 10))
      }
      throw new Error('Missing import confirmation')
    }
    const original = window.fetch
    const backup = () => Response.json({ 'config/font': 'stale' })
    const before = localStorage.getItem('config/font')
    const hash = () => localStorage.getItem('cache/auto-import-settings-hash')
    const previous = hash()
    try {
      s.autoImportSettings.value = true
      let release
      window.fetch = () => new Promise((resolve) => (release = () => resolve(backup())))
      const old = s.importSettingsFromUrl({ confirm: false })
      s.autoImportSettings.value = false
      release()
      await old
      s.autoImportSettings.value = true
      window.fetch = async () => backup()
      const pending = s.importSettingsFromUrl()
      await waitForConfirmation()
      s.importSettingsUrl.value = '/new'
      d.resolveConfirmDialog('confirm', true)
      await pending
      if (d.confirmDialogState.value || s.skipImportSettingsConfirm.value)
        throw new Error('Stale confirmation')
      const delayed = s.importSettingsFromUrl()
      await waitForConfirmation()
      window.fetch = async () => Response.json({})
      await s.importSettingsFromUrl({ force: true })
      if (d.confirmDialogState.value) throw new Error('Previous prompt still active')
      await delayed
      if (hash() !== previous || before !== localStorage.getItem('config/font'))
        throw new Error('Stale write')

      s.autoImportSettings.value = false
      window.fetch = async () => backup()
      const manual = s.importSettingsFromUrl({ force: true })
      await waitForConfirmation()
      d.resolveConfirmDialog('cancel')
      await manual
      return true
    } finally {
      window.fetch = original
    }
  }
  assert.ok(await page.evaluate(`(${imports.toString()})()`), 'Cancel stale URL imports')

  await page.evaluate("location.hash='#/settings?section=backendSettings'")
  assert.notEqual(
    await waitFor(() =>
      page.evaluate(`!!document.querySelector('[data-setting-key$=".allowLan"] input')`),
    ),
    null,
  )
  const writes = async () => {
    const { driver } = await import('/src/assembly/driver/index.ts')
    const { configs, updateConfigs, fetchConfigs } = await import('/src/assembly/config.ts')
    const { beginBackendSession } = await import('/src/store/setup.ts')
    const api = driver().config
    const actual = { ...configs.value, 'allow-lan': true, tun: { enable: false, stack: 'gVisor' } }
    const patches = []
    api.fetch = async () => JSON.parse(JSON.stringify(actual))
    await fetchConfigs()
    api.patch = async (patch) => {
      patches.push(patch)
      if (patch.tun?.stack) Object.assign(actual.tun, patch.tun)
      else throw new Error('rejected')
    }
    const port = document.querySelector('#port-mixed-port')
    const initialPort = port.value
    port.value = '8123'
    port.dispatchEvent(new Event('change'))
    const rejected = updateConfigs({ tun: { enable: true } })
    const stack = updateConfigs({ tun: { stack: 'System' } })
    const status = (await Promise.allSettled([rejected, stack])).map((r) => r.status)
    const portRestored = initialPort === '7890' && port.value === initialPort
    const read = api.fetch
    api.fetch = async () => {
      throw new Error('offline')
    }
    const toggle = document.querySelector('[data-setting-key$=".allowLan"] input')
    toggle.click()
    const [blocked] = await Promise.allSettled([updateConfigs({ tun: { stack: 'Mixed' } })])
    status.push(blocked.status)
    const retained = configs.value['allow-lan'] && toggle.checked
    api.fetch = read
    api.patch = async () => {
      actual['allow-lan'] = false
      throw new Error('timeout after apply')
    }
    await updateConfigs({ 'allow-lan': false }).catch(() => {})
    const recovered = configs.value['allow-lan']
    let finish
    api.patch = () => new Promise((resolve) => (finish = resolve))
    const first = updateConfigs({ port: 8001 })
    const queued = updateConfigs({ port: 8002 })
    await Promise.resolve()
    beginBackendSession()
    api.patch = async (patch) => patches.push(patch)
    await updateConfigs({ port: 8003 })
    finish()
    await Promise.all([first, queued])
    return {
      patches,
      status,
      retained,
      recovered,
      portRestored,
    }
  }
  assert.deepEqual(await page.evaluate(`(${writes.toString()})()`), {
    portRestored: true,
    patches: [
      { 'mixed-port': 8123 },
      { tun: { enable: true } },
      { tun: { enable: false, stack: 'System' } },
      { 'allow-lan': false },
      { port: 8003 },
    ],
    status: ['rejected', 'fulfilled', 'rejected'],
    retained: true,
    recovered: false,
  })
} finally {
  await h.close()
  await server.close()
}
