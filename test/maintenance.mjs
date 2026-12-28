import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { startHarness } from './lib/harness.mjs'
const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false } })
await server.listen()
const harness = await startHarness({
  groups: 4,
  nodes: 5,
  connections: 2,
  appUrl: server.resolvedUrls.local[0].replace(/\/$/, ''),
})
try {
  const page = await harness.openProxiesPage({
    viewport: { width: 390, height: 844, mobile: true },
  })
  assert.notEqual(await page.waitForCards(1), null)
  const probe = async () => {
    const { beginBackendSession } = await import('/src/store/setup.ts')
    const { isDashboardSettings } = await import('/src/helper/dashboard-settings.ts')
    const { importSettingsFromUrl, syncSettingsFromCore } =
      await import('/src/helper/auto-import-settings.ts')
    const { default: IPCheck } = await import('/src/components/overview/IPCheck.vue')
    const { ipCheckPrimaryResult, ipCheckSecondaryResult } = await import('/src/helper/overview.ts')
    const { driver } = await import('/src/assembly/driver/index.ts')
    const { setSyncedSettings } = await import('/src/assembly/storage.ts')
    const { applyDashboardSettingsToStorage } = await import('/src/helper/utils.ts')
    const { getPublicIPInfo } = await import('/src/api/geoip.ts')
    const { buildEarthRoutes } = await import('/src/components/overview/earth/routes.ts')
    const { createEarthRenderSnapshot } =
      await import('/src/components/overview/earth/render-snapshot.ts')
    const { proxyMap } = await import('/src/assembly/proxies/index.ts')
    const { stopConnections, activeConnections } = await import('/src/assembly/connections.ts')
    const vue = await import(
      performance.getEntriesByType('resource').find((e) => e.name.includes('/deps/vue.js')).name
    )
    const { default: Topology } = await import('/src/components/overview/TopologyCharts.vue')
    const { echarts } = await import('/src/composables/use-echart.ts')
    const pause = (ms) => new Promise((r) => setTimeout(r, ms))
    const mount = (comp) => {
      const target = document.createElement('div')
      document.body.appendChild(target)
      const vnode = vue.h(comp)
      vnode.appContext = document.querySelector('#app').__vue_app__._context
      vue.render(vnode, target)
      return {
        target,
        vm: vnode.component.setupState,
        close: () => {
          vue.render(null, target)
          target.remove()
        },
      }
    }
    const result = {}
    const system = driver().system
    const initial = { ...system }
    let reads = 0
    system.setStorage = async () => {}
    system.getStorage = async () => {
      reads++
      return null
    }
    const config = { 'config/font': 'Inter' }
    result.falseSuccess = await setSyncedSettings(config).then(
      () => true,
      () => false,
    )
    result.reads = reads
    const origFetch = window.fetch
    const invalid = { ...config, 'config/overview-card-order': '{}' }
    window.fetch = async () => Response.json(invalid)
    system.getStorage = async () => invalid
    result.invalid = [
      await importSettingsFromUrl({ force: true, confirm: false }),
      await syncSettingsFromCore({ force: true, confirm: false }).then(
        () => true,
        () => false,
      ),
      isDashboardSettings({ 'setup/api-list': '[]' }),
      isDashboardSettings({ ...config, 'config/settings-menu-order': '["proxies"]' }),
    ]
    Object.assign(system, initial)
    const backup = localStorage.getItem('config/font')
    try {
      applyDashboardSettingsToStorage(invalid)
    } catch {
      result.invalid.push(false)
    }
    result.partial = localStorage.getItem('config/font') === 'Inter'
    localStorage.removeItem('config/overview-card-order')
    if (backup === null) localStorage.removeItem('config/font')
    else localStorage.setItem('config/font', backup)
    let calls = 0
    window.fetch = async () => {
      calls++
      await pause(10)
      return Response.json({ ip: '8.8.8.8' })
    }
    await Promise.all([getPublicIPInfo('ip.sb'), getPublicIPInfo('ip.sb')])
    result.calls = calls
    calls = 0
    window.fetch = async () => {
      if (++calls === 1) throw new TypeError('offline')
      return Response.json({ ip: '8.8.8.8' })
    }
    result.retry = await getPublicIPInfo('ip.sb').then(
      () => true,
      () => false,
    )
    const delayed = []
    window.fetch = async (url) => new Promise((resolve) => delayed.push({ url, resolve }))
    const old = mount(IPCheck)
    old.close()
    const next = mount(IPCheck)
    for (const { url, resolve } of delayed.slice().reverse()) {
      const stale = delayed.find((item) => item.url === url).resolve === resolve
      const ip = stale ? '1.1.1.1' : '8.8.8.8'
      resolve(Response.json(url.includes('ipip.net') ? { ret: 'ok', data: { ip } } : { ip }))
      await pause(0)
    }
    result.remount = [
      delayed.length,
      ipCheckPrimaryResult.value.info?.ip,
      ipCheckSecondaryResult.value.info?.ip,
    ]
    next.close()
    calls = 0
    window.fetch = async () => {
      calls++
      return new Response(null, { status: 403 })
    }
    result.permanent = await getPublicIPInfo('ip.sb').then(
      () => false,
      () => calls === 1,
    )
    window.fetch = origFetch
    const con = (host, download, chain = 'Proxy') => ({
      metadata: { host, destinationIP: '8.8.8.8', sourceIP: '10.0.0.1' },
      download,
      chains: [chain],
      uploadSpeed: 2,
      downloadSpeed: 4,
      rule: 'MATCH',
      rulePayload: '',
    })
    proxyMap.value.DIRECT = { type: 'Direct' }
    const connections = ['a', 'b', 'c', 'd', 'e'].map((host, i) => con(host, 100 - i))
    connections.push(
      con('late', 60),
      con('Late.', 60),
      con('shared', 80),
      con('Shared', 80, 'DIRECT'),
      con('small', 10, 'DIRECT'),
    )
    const { routes } = await buildEarthRoutes(connections, '1.1.1.1', 'en', async (ips) =>
      Object.fromEntries(
        ips.map((ip, i) => [ip, { ip, latitude: 1 + i, longitude: 2, city: 'X', country: 'Y' }]),
      ),
    )
    const dest = createEarthRenderSnapshot(routes).endpoints.find((x) => x.role === 'destination')
    result.top = dest.topHosts.map((x) => [x.host.toLowerCase(), x.downloaded])
    result.stats = routes.map((r) => [r.direct, r.connections, r.upload, r.download])
    stopConnections()
    activeConnections.value = [con('a', 40)]
    const topo = mount(Topology)
    await pause(150)
    const chart = echarts.getInstanceByDom(topo.vm.chartRef)
    const opt = chart.getOption()
    const edge = opt.series[0]?.links[0]
    const tip = () => opt.tooltip[0].formatter({ dataType: 'edge', data: edge })
    const before = tip()
    topo.vm.isManuallyPaused = true
    await vue.nextTick()
    activeConnections.value = []
    await vue.nextTick()
    result.frozen = [!topo.vm.isEmpty, tip() === before]
    topo.vm.isManuallyPaused = false
    await vue.nextTick()
    result.resumed = topo.vm.isEmpty
    activeConnections.value = [con('b', 80)]
    await vue.nextTick()
    chart.dispatchAction({ type: 'showTip', seriesIndex: 0, dataIndex: 0 })
    await vue.nextTick()
    activeConnections.value = []
    await vue.nextTick()
    result.hover = !topo.vm.isEmpty
    chart.dispatchAction({ type: 'hideTip' })
    await vue.nextTick()
    result.hoverResumed = topo.vm.isEmpty
    activeConnections.value = [con('c', 80)]
    await vue.nextTick()
    topo.vm.isManuallyPaused = true
    await vue.nextTick()
    beginBackendSession()
    result.cleared = topo.vm.isEmpty
    topo.close()
    return result
  }
  const result = await page.evaluate(`(${probe.toString()})()`)
  assert.deepEqual(result, {
    falseSuccess: false,
    reads: 1,
    invalid: [false, false, false, true, false],
    partial: false,
    calls: 1,
    retry: true,
    remount: [4, '8.8.8.8', '8.8.8.8'],
    permanent: true,
    top: [
      ['shared', 160],
      ['late', 120],
      ['a', 100],
      ['b', 99],
      ['c', 98],
    ],
    stats: [
      [false, 8, 16, 32],
      [true, 2, 4, 8],
    ],
    frozen: [true, true],
    resumed: true,
    hover: true,
    hoverResumed: true,
    cleared: true,
  })
  console.log('Backups, IP probes, domain totals and topology snapshots passed.')
  const race = async () => {
    const jobs = []
    let requests = 0
    const statuses = []
    self.postMessage = ({ status }) => statuses.push(status)
    navigator.storage.estimate = () => new Promise((resolve) => jobs.push(resolve))
    self.fetch = async () => {
      requests++
      throw new TypeError('offline')
    }
    await import('/src/components/overview/earth/geoip.worker.ts?lock-test')
    const run = (type) => self.onmessage({ data: { type } })
    run('download')
    run('download')
    run('cancel')
    const concurrent = jobs.length
    jobs.splice(0).forEach((resolve) => resolve({}))
    await new Promise((resolve) => setTimeout(resolve, 10))
    const cancelled = requests
    run('download')
    jobs.splice(0).forEach((resolve) => resolve({}))
    await new Promise((resolve) => setTimeout(resolve, 10))
    return { concurrent, cancelled, requests, statuses }
  }
  const lock = await page.evaluate(
    `(async()=>{const prev=[window.onmessage,window.postMessage,window.fetch,navigator.storage.estimate];try{return await (${race.toString()})()}finally{[window.onmessage,window.postMessage,window.fetch,navigator.storage.estimate]=prev}})()`,
  )
  assert.deepEqual(lock, {
    concurrent: 1,
    cancelled: 0,
    requests: 1,
    statuses: ['downloading', 'idle', 'downloading', 'error'],
  })
  console.log('GeoIP download lock, cancellation and retry passed.')
} finally {
  await harness.close()
  await server.close()
}
