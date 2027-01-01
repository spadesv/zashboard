import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { waitFor } from './lib/cdp.mjs'
import { startHarness } from './lib/harness.mjs'
import { checkThemeSettings } from './theme-settings.mjs'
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
  const places = await page.evaluate(`(async () => {
    const { geoIPName } = await import('/src/helper/geoip-name.ts')
    const names = { en: 'Germany', 'zh-CN': '德国', ru: 'Германия' }
    return [
      geoIPName(names, 'zh-TW', 'DE'),
      geoIPName(names, 'zh-CN', 'DE'),
      geoIPName(names, 'ru-RU', 'DE'),
      geoIPName({ 'zh-Hant': '倫敦', 'zh-CN': '伦敦' }, 'zh-TW'),
      geoIPName({ en: 'London', 'zh-CN': '伦敦' }, 'zh-TW'),
    ]
  })()`)
  assert.deepEqual(places, ['德國', '德国', 'Германия', '倫敦', 'London'])
  const probe = async () => {
    const { activeBackend, beginBackendSession } = await import('/src/store/setup.ts')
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
    const mount = (comp, props) => {
      const target = document.createElement('div')
      document.body.appendChild(target)
      const vnode = vue.h(comp, props)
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
    const { default: DnsQuery } = await import('/src/components/settings/backend/DnsQuery.vue')
    const dns = mount(DnsQuery)
    const originalQuery = driver().config.queryDNS
    let resolveOld
    driver().config.queryDNS = () => new Promise((resolve) => (resolveOld = resolve))
    dns.vm.resultList = [{ type: 1, data: '192.0.2.1' }]
    dns.vm.details = { country: 'old' }
    const oldQuery = dns.vm.query()
    result.dnsCleared = [dns.vm.resultList.length, dns.vm.details]
    driver().config.queryDNS = async () => {
      throw Error('DNS failed')
    }
    await dns.vm.query()
    resolveOld({ Answer: [{ type: 5, data: 'stale.invalid' }] })
    await oldQuery
    result.afterFailure = [dns.vm.resultList.length, dns.vm.details]
    driver().config.queryDNS = originalQuery
    dns.close()

    const { default: Background } =
      await import('/src/components/settings/general/BackgroundSettings.vue')
    const { customBackgroundURL, defaultTheme, appearanceMode } =
      await import('/src/store/settings.ts')
    const { saveBase64ToIndexedDB, getBase64FromIndexedDB } =
      await import('/src/helper/indexeddb.ts')
    const background = mount(Background)
    const state = () => [customBackgroundURL.value, defaultTheme.value, appearanceMode.value]
    const initialState = state()
    const { i18n } = await import('/src/i18n/index.ts')
    const notified = (key) => document.body.textContent.includes(i18n.global.t(key))
    const openDatabase = IDBFactory.prototype.open
    try {
      IDBFactory.prototype.open = function (...args) {
        if (args[0] === 'base64') throw new DOMException('Access denied', 'SecurityError')
        return openDatabase.apply(this, args)
      }
      customBackgroundURL.value = 'local-image-old'
      await pause(30)
      result.readFailed = notified('backgroundReadFailed')
    } finally {
      IDBFactory.prototype.open = openDatabase
      customBackgroundURL.value = initialState[0]
    }
    await saveBase64ToIndexedDB('old')
    const put = IDBObjectStore.prototype.put
    const confirm = window.confirm
    let prompts = 0
    window.confirm = () => {
      prompts++
      return true
    }
    IDBObjectStore.prototype.put = function (...args) {
      const request = put.apply(this, args)
      if (this.name === 'base64')
        request.addEventListener('success', () => {
          result.aborted = true
          this.transaction.abort()
        })
      return request
    }
    const upload = (svg) =>
      background.vm.handlerFileChange({
        target: { files: [new File([svg], 'test.svg', { type: 'image/svg+xml' })] },
      })
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="2" height="2"><rect width="2" height="2"/></svg>'
    try {
      await upload('invalid')
      result.decodeFailed = notified('backgroundSaveFailed')
      await upload(svg)
      result.preserved = [
        await getBase64FromIndexedDB(),
        JSON.stringify(state()) === JSON.stringify(initialState),
        prompts,
      ]
      IDBObjectStore.prototype.put = put
      await upload(svg)
      result.saved =
        (await getBase64FromIndexedDB()).startsWith('data:image/') &&
        customBackgroundURL.value.startsWith('local-image-')
      await background.vm.handlerBackgroundURLChange('')
    } finally {
      window.confirm = confirm
      IDBObjectStore.prototype.put = put
      ;[customBackgroundURL.value, defaultTheme.value, appearanceMode.value] = initialState
      background.close()
    }
    const { default: ProxyNodeCard } = await import('/src/components/proxies/ProxyNodeCard.vue')
    const missing = mount(ProxyNodeCard, { name: 'missing', provider: 'missing' })
    await missing.vm.handlerLatencyTest()
    result.missing = [missing.target.childElementCount, missing.vm.typeDescription]
    missing.close()
    const system = driver().system

    const { default: UpgradeCore } =
      await import('/src/components/settings/backend/UpgradeCoreModal.vue')
    const { resolveConfirmDialog } = await import('/src/helper/confirm-dialog.ts')
    const originalUpgrade = system.upgradeCore
    const permission = activeBackend.value.allowCoreUpgrade
    const language = i18n.global.locale
    const originalLanguage = language.value
    const modal = mount(UpgradeCore, { modelValue: true })
    try {
      activeBackend.value.allowCoreUpgrade = true
      let toast
      let progress
      system.upgradeCore = async () => {
        toast = document.querySelector('.app-toast[data-toast-type="info"]')
        progress = toast?.querySelector('.app-toast__content').textContent
        throw Error('Upgrade failed')
      }
      for (const locale of ['zh-CN', 'zh-TW', 'en-US', 'ru-RU']) {
        language.value = locale
        const messages = i18n.global.getLocaleMessage(locale)
        for (const [channel, key] of [
          ['auto', 'upgradingLatest'],
          ['release', 'upgradingToRelease'],
          ['alpha', 'upgradingToAlpha'],
        ]) {
          const pending = modal.vm.handlerClickUpgradeCore(channel)
          resolveConfirmDialog('confirm')
          await pending
          if (
            !progress ||
            progress !== messages[key] ||
            toast.dataset.toastType !== 'error' ||
            toast.querySelector('.app-toast__content').textContent !== 'Upgrade failed'
          ) {
            throw new Error(`Unexpected ${locale} upgrade notification for ${channel}: ${progress}`)
          }
        }
      }
    } finally {
      modal.close()
      system.upgradeCore = originalUpgrade
      activeBackend.value.allowCoreUpgrade = permission
      language.value = originalLanguage
    }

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
    await Promise.all([getPublicIPInfo('ip-info.com'), getPublicIPInfo('ip-info.com')])
    result.calls = calls
    calls = 0
    window.fetch = async () => {
      if (++calls === 1) throw new TypeError('offline')
      return Response.json({ ip: '8.8.8.8' })
    }
    result.retry = await getPublicIPInfo('ip-info.com').then(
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
      resolve(Response.json(url.includes('i5p.com') ? { code: 0, data: { ip } } : { ip }))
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
    result.permanent = await getPublicIPInfo('ip-info.com').then(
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

    const { default: Earth } = await import('/src/components/overview/EarthGlobeCard.vue')
    const originalWorker = window.Worker
    const originalTimeout = window.setTimeout
    const timers = new Map()
    const messages = []
    const workers = []
    let stopped = 0
    const globe = mount(Earth)
    const { vm } = globe
    clearTimeout(vm.initTimer)
    try {
      window.setTimeout = (fn, delay, ...args) => {
        if (delay === 15_000 || delay === 60_000) timers.set(delay, fn)
        return originalTimeout(fn, delay, ...args)
      }
      window.Worker = class {
        constructor() {
          workers.push(this)
        }
        postMessage(message) {
          messages.push(message)
        }
        terminate() {
          stopped++
        }
        send(data) {
          this.onmessage({ data })
        }
      }
      vm.startWorker()
      const [firstWorker] = workers
      timers.get(60_000)()
      result.slowInit = [vm.workerSlow, stopped]
      firstWorker.send({ type: 'status', status: 'ready' })
      vm.originIP = '1.1.1.1'
      vm.originStatus = 'ready'
      activeConnections.value = [con('a', 40)]
      const lookup = async () => {
        const pending = vm.refreshRoutes()
        await pause(0)
        return { pending, id: messages.at(-1).id }
      }
      const first = await lookup()
      timers.get(15_000)()
      result.slowLookup = [vm.workerSlow, vm.lookupIssue, stopped]
      const locations = {
        '1.1.1.1': { latitude: 1, longitude: 2 },
        '8.8.8.8': { latitude: 3, longitude: 4 },
      }
      firstWorker.send({ type: 'lookup', id: first.id, locations })
      await first.pending
      await vm.refreshRoutes()
      result.late = [vm.routeCount, vm.showRetry, messages.length]
      vm.invalidateLocations()
      const failed = await lookup()
      firstWorker.send({ type: 'lookup-error', id: failed.id })
      await failed.pending
      await vm.refreshRoutes()
      result.lookupError = [vm.databaseStatus, vm.lookupIssue, stopped, messages.length]
      vm.retry()
      const stale = await lookup()
      beginBackendSession()
      firstWorker.send({ type: 'lookup', id: stale.id, locations })
      await stale.pending
      result.stale = [vm.routeCount, vm.locationCache.size, stopped]
      firstWorker.onerror()
      result.crash = [vm.databaseStatus, stopped]
      vm.retry()
      firstWorker.send({ type: 'status', status: 'error' })
      result.recovery = [vm.databaseStatus, messages.map((m) => m.type)]
    } finally {
      globe.close()
      window.Worker = originalWorker
      window.setTimeout = originalTimeout
    }
    return result
  }
  const result = await page.evaluate(`(${probe.toString()})()`)
  assert.deepEqual(result, {
    dnsCleared: [0, null],
    readFailed: true,
    decodeFailed: true,
    afterFailure: [0, null],
    aborted: true,
    preserved: ['old', true, 0],
    saved: true,
    missing: [0, ''],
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
    slowInit: [true, 0],
    slowLookup: [false, 'slow', 0],
    late: [1, false, 2],
    lookupError: ['ready', 'error', 0, 3],
    stale: [0, 0, 0],
    crash: ['error', 1],
    recovery: ['checking', ['init', 'lookup', 'lookup', 'lookup', 'init']],
  })
  console.log(
    'Upgrade notifications, backups, IP probes, GeoIP lookups, domain totals and topology snapshots passed.',
  )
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
    const waitForStatus = async (status) => {
      const start = performance.now()
      while (!statuses.includes(status)) {
        if (performance.now() - start > 3000) throw Error('Missing GeoIP status: ' + status)
        await new Promise((resolve) => setTimeout(resolve, 10))
      }
    }
    run('download')
    run('download')
    run('cancel')
    const concurrent = jobs.length
    jobs.splice(0).forEach((resolve) => resolve({}))
    await waitForStatus('idle')
    const cancelled = requests
    run('download')
    jobs.splice(0).forEach((resolve) => resolve({}))
    await waitForStatus('error')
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
  const checkUpdates = async () => {
    const { fetchWithLocalCache } = await import('/src/helper/cache.ts')
    const { driver } = await import('/src/assembly/driver/index.ts')
    const { fetchConfigs } = await import('/src/assembly/config.ts')
    const { upgradeUI, checkUIUpdate, zashboardVersion } = await import('/src/assembly/version.ts')
    const { autoUpgradeDashboard } = await import('/src/store/settings.ts')
    const { beginBackendSession } = await import('/src/store/setup.ts')
    const { confirmDialogState, resolveConfirmDialog } =
      await import('/src/helper/confirm-dialog.ts')
    const { getPublicIPInfo } = await import('/src/api/geoip.ts')
    const tick = () => new Promise((resolve) => setTimeout(resolve, 0))
    const result = {}
    const original = window.fetch
    const codes = async (api, status, retryAfter) => {
      let calls = 0
      const start = performance.now()
      window.fetch = async () => {
        calls++
        return new Response(null, {
          status,
          headers: retryAfter ? { 'Retry-After': retryAfter } : {},
        })
      }
      await getPublicIPInfo(api).catch(() => {})
      if (retryAfter === 'bad 2099') result.backoff = performance.now() - start >= 340
      if (retryAfter === '1') result.waited = performance.now() - start >= 990
      return calls
    }
    result.attempts = [
      await codes('myip.la', 400),
      await codes('ip-info.com', 400),
      await codes('ip-info.com', 429, '1'),
      await codes('myip.la', 429, '60'),
      await codes('myip.la', 429, 'bad 2099'),
      await codes('ip-info.com', 429, new Date(Date.now() + 60000).toUTCString()),
    ]

    const url = 'https://api.github.com/repos/spadesv/zashboard/releases/latest'
    const cacheKey = 'cache/' + url
    const version = zashboardVersion.value
    const data = {
      tag_name: version.replace(/-r(\d+)$/, (_, revision) => `-r${Number(revision) + 1}`),
    }
    const storage = Storage.prototype
    const { getItem, setItem, removeItem } = storage
    const denied = () => {
      throw new DOMException('Storage unavailable')
    }
    let fetches = 0
    window.fetch = async () => {
      fetches++
      return Response.json(data)
    }
    localStorage.setItem(cacheKey, '{')
    try {
      storage.setItem = denied
      result.full =
        (await fetchWithLocalCache(url, version)).tag_name === data.tag_name &&
        localStorage.getItem(cacheKey) === null
      setItem.call(localStorage, cacheKey, '{}')
      storage.removeItem = denied
      await fetchWithLocalCache(url, version)
      storage.getItem = denied
      await fetchWithLocalCache(url, version)
    } finally {
      Object.assign(storage, { getItem, setItem, removeItem })
      window.fetch = original
    }
    result.fetches = fetches
    localStorage.setItem(cacheKey, JSON.stringify({ timestamp: Date.now(), version, data }))
    const { config, system } = driver()
    const source = 'https://github.com/spadesv/zashboard/releases/latest/download/dist.zip'
    let finish
    let upgrades = 0
    system.upgradeUI = async () => {
      upgrades++
    }
    config.fetch = () =>
      new Promise((resolve) => {
        finish = resolve
      })
    const loading = fetchConfigs()
    autoUpgradeDashboard.value = true
    await checkUIUpdate()
    await tick()
    result.before = upgrades
    finish({ 'external-ui-url': source })
    await loading
    await tick()
    result.after = upgrades
    config.fetch = async () => ({ 'external-ui-url': 'https://example.invalid/wrong.zip' })
    await fetchConfigs()
    result.mismatch = await upgradeUI()
    result.sources = [source, 'https://example.invalid/wrong.zip'].every((text) =>
      document.body.textContent.includes(text),
    )
    config.fetch = async () => {
      throw new Error('offline')
    }
    await fetchConfigs().catch(() => {})
    result.failed = await upgradeUI(true)
    config.fetch = async () => ({})
    await fetchConfigs()
    result.unknown = await upgradeUI(true)
    let starts = 0
    const manual = upgradeUI(false, () => starts++)
    await tick()
    result.confirm = !!confirmDialogState.value && starts === 0
    resolveConfirmDialog('confirm')
    result.manual = await manual
    const stale = upgradeUI()
    await tick()
    beginBackendSession()
    result.stale = await stale
    result.sent = [starts, upgrades]
    return result
  }
  assert.deepEqual(await page.evaluate(`(${checkUpdates.toString()})()`), {
    attempts: [1, 1, 2, 1, 2, 1],
    backoff: true,
    waited: true,
    full: true,
    fetches: 3,
    before: 0,
    after: 1,
    mismatch: false,
    sources: true,
    failed: false,
    unknown: false,
    confirm: true,
    manual: true,
    stale: false,
    sent: [1, 2],
  })
  console.log('IP retry limits, update cache and dashboard upgrade guards passed.')
  const checkStreams = async () => {
    const { driver } = await import('/src/assembly/driver/index.ts')
    const { backendProbe } = await import('/src/assembly/version.ts')
    const { createClashWebSocket } = await import('/src/api/clash.ts')
    const { beginBackendSession } = await import('/src/store/setup.ts')
    const { sourceIPLabelList } = await import('/src/store/settings.ts')
    const { getIPLabelFromMap } = await import('/src/helper/source-ip.ts')
    const { initLogs, logs, stopLogs } = await import('/src/assembly/logs.ts')
    const result = {}
    sourceIPLabelList.value = [
      { key: '/[', label: 'invalid' },
      { key: '[', label: 'bracket' },
      { key: '10.0.0.1', label: '$&$$' },
      { key: '/^192', label: 'pattern' },
      { key: '172.16.0.0/16', label: 'range' },
      { key: '::1', label: 'suffix' },
      { key: '10.0.0.2', label: 'other', scope: ['other'] },
    ]
    await Promise.resolve()
    result.labels = ['192.0.2.1', '172.16.0.2', 'fe80::1', '10.0.0.2'].map(getIPLabelFromMap)
    driver().logs.subscribe = (_, push) => {
      push([{ type: 'info', payload: '10x0x0x1:80 10.0.0.1:80' }])
      return { close() {} }
    }
    initLogs()
    result.log = logs.value[0].payload
    stopLogs()
    const { WebSocket, setTimeout } = window
    let probes = 0
    driver().system.probe = async () => ({ ok: ++probes === 1 })
    const exhaust = async (path) => {
      const sockets = []
      let reconnect
      let retry
      window.WebSocket = class {
        constructor() {
          sockets.push(this)
        }
      }
      window.setTimeout = (callback, ms, ...args) => {
        if (ms === 8000) return setTimeout(callback, ms, ...args)
        if (ms === 60000) retry = callback
        else reconnect = callback
      }
      try {
        const stream = createClashWebSocket(path)
        for (let i = 0; i < 13; i++) {
          sockets[i].onclose({})
          reconnect()
        }
        if (path === 'memory') {
          const before = sockets.length
          retry()
          sockets.at(-1).onclose({})
          reconnect()
          result.foreground = [before, sockets.length]
          await Promise.resolve()
          beginBackendSession()
          retry()
          result.foreground.push(sockets.length)
        }
        stream.close()
        retry()
      } finally {
        Object.assign(window, { WebSocket, setTimeout })
      }
      await Promise.resolve()
      return [sockets.length, probes, backendProbe.value.status]
    }
    result.logs = await exhaust('logs')
    result.live = await exhaust('traffic')
    result.down = await exhaust('memory')
    beginBackendSession()
    return result
  }
  assert.deepEqual(await page.evaluate(`(${checkStreams.toString()})()`), {
    labels: ['pattern', 'range', 'suffix', '10.0.0.2'],
    log: '10x0x0x1:80 10.0.0.1 ($&$$) :80',
    logs: [13, 0, 'connected'],
    live: [13, 1, 'connected'],
    down: [14, 2, 'failed'],
    foreground: [13, 14, 14],
  })
  console.log('IP labels and stream failure isolation passed.')

  const checkLatency = async () => {
    const p = await import('/src/assembly/proxies/index.ts')
    const { driver } = await import('/src/assembly/driver/index.ts')
    const { speedtestTimeout, speedtestMode, IPv6test } = await import('/src/store/settings.ts')
    const { applyDashboardSettingsToStorage } = await import('/src/helper/dashboard-settings.ts')
    const api = driver().proxies
    const name = p.proxyMap.value['Group-000'].all[0]
    const original = p.getProviderNameByProxy(name)
    const other = p.proxyProviederList.value.find((item) => item.name !== original)
    other.proxies.push({ ...p.proxyMap.value[name], 'provider-name': other.name })
    IPv6test.value = true
    speedtestMode.value = 'core'
    let finish
    api.testGroup = () =>
      new Promise((resolve) => {
        finish = resolve
      })
    const group = p.proxyGroupLatencyTest('Group-000')
    p.proxyMap.value[name]['provider-name'] = other.name
    api.testGroup = async () => ({ [name]: 20 })
    finish({ [name]: 15 })
    await group
    const ipv6 = [original, other.name].map((owner) => p.getIPv6ByName(name, owner) ?? null)
    IPv6test.value = false
    const timeouts = []
    api.testProviderNode = async (_provider, _node, _url, timeout) => {
      timeouts.push(timeout)
      return 10
    }
    for (const value of [1, 32767, 0, 32768, 1.5, NaN]) {
      speedtestTimeout.value = value
      await p.proxyLatencyTest(name)
    }
    await p.proxyLatencyTest(name, undefined, -1)
    applyDashboardSettingsToStorage({ 'config/speedtest-timeout': '123ms' })
    return { ipv6, timeouts, imported: localStorage.getItem('config/speedtest-timeout') }
  }
  assert.deepEqual(await page.evaluate(`(${checkLatency.toString()})()`), {
    ipv6: [true, null],
    timeouts: [1, 32767, 5000, 5000, 5000, 5000, 5000],
    imported: '5000',
  })

  const checkThemes = async () => {
    const { customThemes, customCSS } = await import('/src/store/settings.ts')
    const { applyCustomThemes, applyCustomCSS } = await import('/src/helper/index.ts')
    const { DEFAULT_THEME } = await import('/src/constant/index.ts')
    const { isDashboardSettings, applyDashboardSettingsToStorage } =
      await import('/src/helper/dashboard-settings.ts')
    const broken = '{invalid-json'
    localStorage.setItem('config/custom-themes', broken)
    applyDashboardSettingsToStorage({
      'config/default-theme': 'carbon-dark',
      'config/dark-theme': 'glacier-dark',
    })
    const recovered = [
      localStorage['config/default-theme'],
      localStorage['config/dark-theme'],
      localStorage['config/custom-themes'],
    ]
    const theme = {
      ...DEFAULT_THEME,
      name: 'Blue "night" [A]',
      '--color-primary': '#123456',
      '--color-extra': 'oklch(70% 0.1 30)',
      '--radius-box': '1rem; --leaked: 1',
      position: 'fixed',
    }
    customThemes.value = [{ ...theme, name: 'carbon-dark' }, theme]
    applyCustomThemes()
    customCSS.value = '.theme-test { --user-css: ok }'
    applyCustomCSS()
    const el = document.createElement('div')
    el.className = 'theme-test'
    el.dataset.theme = theme.name
    document.body.appendChild(el)
    applyDashboardSettingsToStorage({
      'config/default-theme': 'dracula',
      'config/dark-theme': 'nord',
    })
    const migrated = [localStorage['config/default-theme'], localStorage['config/dark-theme']]
    applyDashboardSettingsToStorage({
      'config/default-theme': theme.name,
      'config/custom-themes': JSON.stringify([theme]),
      'config/dark-theme': 'missing',
    })
    const rule = [...document.head.querySelectorAll('style.custom-theme')]
      .map((style) => style.sheet.cssRules[0])
      .find((rule) => el.matches(rule.selectorText))
    const css = getComputedStyle(el)
    return [
      recovered,
      migrated,
      localStorage['config/default-theme'],
      localStorage['config/dark-theme'],
      isDashboardSettings({ 'config/custom-themes': JSON.stringify([theme]) }),
      css.getPropertyValue('--color-primary').trim(),
      css.getPropertyValue('--color-extra').trim(),
      css.getPropertyValue('--user-css').trim(),
      rule.style.getPropertyValue('--leaked'),
      rule.style.position,
    ]
  }
  assert.deepEqual(await page.evaluate(`(${checkThemes.toString()})()`), [
    ['carbon-dark', 'glacier-dark', '{invalid-json'],
    ['dark', 'light'],
    'Blue "night" [A]',
    'dark',
    true,
    '#123456',
    'oklch(70% 0.1 30)',
    'ok',
    '',
    '',
  ])

  const checkProviders = async () => {
    const { runProviderAction } = await import('/src/helper/backend-actions.ts')
    const { sourceIPFilter, connectionFilter } = await import('/src/store/connections.ts')
    const { activeBackend, beginBackendSession, addBackend } = await import('/src/store/setup.ts')
    sourceIPFilter.value = ['192.0.2.1']
    connectionFilter.value = 'example'
    beginBackendSession()
    const retained = sourceIPFilter.value?.[0]
    let refreshes = 0
    const refresh = async () => {
      refreshes++
    }
    await runProviderAction('current', async () => {}, refresh)
    const pending = runProviderAction('old', async () => {}, refresh)
    const failed = runProviderAction(
      'old',
      async () => {
        throw Error('stale provider error')
      },
      refresh,
    )
    const { uuid, ...backend } = activeBackend.value
    addBackend({ ...backend, label: 'second' })
    await Promise.all([pending, failed])
    return [
      activeBackend.value.uuid !== uuid,
      retained,
      sourceIPFilter.value,
      connectionFilter.value,
      refreshes,
      document.body.textContent.includes('stale provider error'),
    ]
  }
  assert.deepEqual(await page.evaluate(`(${checkProviders.toString()})()`), [
    true,
    '192.0.2.1',
    null,
    'example',
    1,
    false,
  ])
  console.log('Latency identity, timeouts, custom themes and provider sessions passed.')
  await page.call('Page.addScriptToEvaluateOnNewDocument', {
    source: "Object.defineProperty(navigator, 'standalone', {value:true})",
  })
  await page.evaluate("location.hash='#/settings';localStorage.setItem('config/language','zh-CN')")
  const refresh = "document.querySelector('button[title=刷新]')"
  const waitForRefresh = async (time) => {
    assert.notEqual(
      await waitFor(
        () =>
          page.evaluate(`performance.timeOrigin !== ${time} && !!${refresh}`).catch(() => false),
        { timeout: 20000 },
      ),
      null,
    )
  }
  const time = await page.evaluate('performance.timeOrigin')
  await page.reload()
  await waitForRefresh(time)
  const simulate = (mode) => {
    const scope = new URL('./', document.baseURI).href
    sessionStorage.result = 'skipped'
    Object.defineProperty(navigator, 'serviceWorker', {
      value:
        mode === 'http'
          ? undefined
          : {
              getRegistration: async () => ({
                scope: mode === 'other' ? scope + 'other/' : scope,
                unregister: async () => {
                  await new Promise((resolve) => setTimeout(resolve, 100))
                  sessionStorage.result = mode
                  if (mode === 'denied') throw Error('denied')
                },
              }),
            },
    })
    return performance.timeOrigin
  }
  for (const mode of ['http', 'other', 'denied', 'unregistered']) {
    const before = await page.evaluate(`(${simulate.toString()})('${mode}')`)
    await page.evaluate(`${refresh}.click()`)
    await waitForRefresh(before)
    assert.equal(
      await page.evaluate('sessionStorage.result'),
      ['http', 'other'].includes(mode) ? 'skipped' : mode,
    )
  }
  console.log('DNS reset, background transactions and dashboard refresh passed.')
  await page.evaluate("location.hash = '#/proxies'")
  assert.notEqual(await page.waitForCards(1), null)
  const checkSources = async () => {
    const { getIPInfo, getPublicIPInfo } = await import('/src/api/geoip.ts')
    const { applyDashboardSettingsToStorage, ipSourceDefaults } =
      await import('/src/helper/dashboard-settings.ts')
    const ipSourceKeys = Object.keys(ipSourceDefaults)
    const { language, ipCheckPrimaryAPI, ipCheckSecondaryAPI, earthIPInfoAPI, IPInfoAPI } =
      await import('/src/store/settings.ts')
    const original = window.fetch
    const urls = []
    let body
    const rejected = (promise) =>
      promise.then(
        () => false,
        () => true,
      )
    try {
      applyDashboardSettingsToStorage(
        Object.fromEntries(
          ipSourceKeys.map((k, i) => [k, ['ipip.net', 'ipapi.is', 'ip.sb', 'ipwho.is'][i]]),
        ),
      )
      const migrated = ipSourceKeys.map((k) => localStorage.getItem(k))
      applyDashboardSettingsToStorage(Object.fromEntries(ipSourceKeys.map((k) => [k, 'ip.sb'])))
      const migratedIPSB = ipSourceKeys.map((k) => localStorage.getItem(k))
      const frame = document.createElement('iframe')
      document.body.appendChild(frame)
      const writeSources = async (values) => {
        const received = new Promise((resolve) => {
          const onStorage = (event) => {
            if (event.key !== ipSourceKeys.at(-1)) return
            window.removeEventListener('storage', onStorage)
            resolve()
          }
          window.addEventListener('storage', onStorage)
        })
        ipSourceKeys.forEach((key, i) => frame.contentWindow.localStorage.setItem(key, values[i]))
        await received
        return [ipCheckPrimaryAPI, ipCheckSecondaryAPI, earthIPInfoAPI, IPInfoAPI].map(
          (s) => s.value,
        )
      }
      const valid = await writeSources(['ipwho.is', 'myip.la', 'i5p.com', 'ipwho.is'])
      const legacy = await writeSources(['ipip.net', 'ipapi.is', 'ip.sb', 'myip.la'])
      const persisted = ipSourceKeys.map((key) => localStorage.getItem(key))
      const future = await writeSources(Array(4).fill('future-source.example'))
      const futurePersisted = ipSourceKeys.map((key) => localStorage.getItem(key))
      await writeSources(['myip.la', 'i5p.com', 'ip-info.com', 'i5p.com'])
      frame.remove()
      language.value = 'zh-CN'
      window.fetch = async (url) => {
        urls.push(url)
        return Response.json(body)
      }
      body = {
        ip: '8.8.8.8',
        location: {
          country_name: '美国',
          province: '加州',
          city: '山景城',
          latitude: '37.42',
          longitude: '-122.08',
        },
      }
      const local = await getPublicIPInfo('myip.la')
      const blocked = await rejected(getIPInfo('8.8.8.8', 'myip.la'))
      const empty = await rejected(getIPInfo('', 'i5p.com'))
      body = {
        code: 0,
        data: {
          ip: '2001:db8::1',
          ip_country_code: 'US',
          isp: 'Example',
          asn: 123,
          latitude: null,
          longitude: 185,
        },
      }
      const dest = await getIPInfo('2001:0DB8:0:0:0:0:0:1', 'i5p.com')
      const mismatch = await rejected(getIPInfo('8.8.8.8', 'i5p.com'))
      body.data.ip = '123'
      const invalid = await rejected(getPublicIPInfo('i5p.com'))
      body.data.ip = '8.8.8.8'
      body.code = 1
      const failed = await rejected(getPublicIPInfo('i5p.com'))
      body = {
        ip: '8.8.8.8',
        country_name: 'United States',
        country: 'US',
        region: 'California',
        city: 'Mountain View',
        isp: 'Example ISP',
        as_name: 'Example AS',
        org: 'Example Org',
        asn: 15169,
        latitude: '37.42',
        longitude: -122.08,
      }
      const ipInfo = await getPublicIPInfo('ip-info.com')
      body = {
        ip: '2001:db8::1',
        country: 'US',
        isp: null,
        as_name: 'Example AS',
        org: 'Example Org',
        latitude: null,
        longitude: '',
      }
      const ipv6 = await getIPInfo('2001:0db8::1', 'ip-info.com')
      const wrong = await rejected(getIPInfo('1.1.1.1', 'ip-info.com'))
      body = { ip: '1.1.1.1', org: 'Example Org' }
      const fallback = await getIPInfo('1.1.1.1', 'ip-info.com')
      return {
        migrated,
        migratedIPSB,
        valid,
        legacy,
        persisted,
        future,
        futurePersisted,
        urls,
        blocked,
        empty,
        mismatch,
        invalid,
        failed,
        local,
        dest,
        ipInfo,
        ipv6,
        wrong,
        organization: fallback.organization,
      }
    } finally {
      window.fetch = original
    }
  }
  assert.deepEqual(await page.evaluate(`(${checkSources.toString()})()`), {
    migrated: ['myip.la', 'i5p.com', 'ip-info.com', 'ipwho.is'],
    migratedIPSB: Array(4).fill('ip-info.com'),
    valid: ['ipwho.is', 'myip.la', 'i5p.com', 'ipwho.is'],
    legacy: ['myip.la', 'i5p.com', 'ip-info.com', 'i5p.com'],
    persisted: ['myip.la', 'i5p.com', 'ip-info.com', 'i5p.com'],
    future: ['myip.la', 'i5p.com', 'myip.la', 'i5p.com'],
    futurePersisted: Array(4).fill('future-source.example'),
    ipInfo: {
      ip: '8.8.8.8',
      country: 'United States',
      region: 'California',
      city: 'Mountain View',
      organization: 'Example ISP',
      asn: '15169',
      latitude: 37.42,
      longitude: -122.08,
    },
    ipv6: {
      ip: '2001:db8::1',
      country: 'US',
      region: '',
      city: '',
      organization: 'Example AS',
      asn: '',
      latitude: null,
      longitude: null,
    },
    wrong: true,
    organization: 'Example Org',
    urls: [
      'https://api.myip.la/cn?json',
      'https://www.i5p.com/api/ip?ip=2001%3A0DB8%3A0%3A0%3A0%3A0%3A0%3A1',
      'https://www.i5p.com/api/ip?ip=8.8.8.8',
      'https://www.i5p.com/api/myip',
      'https://www.i5p.com/api/myip',
      'https://ip-info.com/json',
      'https://ip-info.com/json?ip=2001%3A0db8%3A%3A1',
      'https://ip-info.com/json?ip=1.1.1.1',
      'https://ip-info.com/json?ip=1.1.1.1',
    ],
    blocked: true,
    empty: true,
    mismatch: true,
    invalid: true,
    failed: true,
    local: {
      ip: '8.8.8.8',
      country: '美国',
      region: '加州',
      city: '山景城',
      latitude: 37.42,
      longitude: -122.08,
      asn: '',
      organization: '',
    },
    dest: {
      ip: '2001:db8::1',
      country: 'US',
      region: '',
      city: '',
      latitude: null,
      longitude: null,
      asn: '123',
      organization: 'Example',
    },
  })
  const checkChunks = async () => {
    const { geoIPChunkStore: writer } = await import('/src/helper/geoip-chunk-store.ts')
    const { geoIPChunkStore: other } = await import('/src/helper/geoip-chunk-store.ts?other')
    const key = 'test-db'
    const stage = (n) => writer.stageStream(key, new Response(new Uint8Array([n])).body)
    const first = await writer.activate(key, await stage(1))
    const next = await stage(2)
    await other.getManifest(key)
    await writer.activate(key, next)
    const read = async (manifest) => (await other.createSource(key, manifest).read(0, 1))[0]
    const short = await stage(3)
    const invalid = await writer.activate(key, { ...short, size: 2 }).then(
      () => false,
      () => true,
    )
    await writer.discard(key, short.generation)
    return [invalid, await read(first), await read(await other.getManifest(key))]
  }
  assert.deepEqual(await page.evaluate(`(${checkChunks.toString()})()`), [true, 1, 2])
  const checkSchema = async () => {
    const { geoIPChunkStore: store } = await import('/src/helper/geoip-chunk-store.ts')
    const open = (version) =>
      new Promise((resolve, reject) => {
        const request = indexedDB.open('zashboard-geoip', version)
        request.onupgradeneeded = () => {
          const db = request.result
          db.deleteObjectStore('chunks')
          db.createObjectStore('chunks', { keyPath: 'wrong' })
          db.createObjectStore('unrelated')
        }
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
    const broken = await open(3)
    broken.onversionchange = () => setTimeout(() => broken.close(), 100)
    const failed = await store.getManifest('test-db').then(
      () => false,
      () => true,
    )
    const signal = new AbortController().signal
    await store.prepareDownload(signal)
    const staged = await store.stageStream('repair-test', new Response('ok').body)
    await store.activate('repair-test', staged)
    await store.prepareDownload(signal)
    const db = await open()
    const result = [
      failed,
      db.version,
      db.objectStoreNames.contains('unrelated'),
      (await store.getManifest('repair-test')).size,
    ]
    db.close()
    return result
  }
  assert.deepEqual(await page.evaluate(`(${checkSchema.toString()})()`), [true, 4, true, 2])
  const checkCaches = async () => {
    const { getConnectionGeoIPInfoSync: lookup } =
      await import('/src/api/connection-geoip-database.ts')
    const { geoIPChunkStore } = await import('/src/helper/geoip-chunk-store.ts')
    const { AsyncMMDBReader } = await import('/src/helper/mmdb.ts')
    const {
      language,
      geoipCountryDatabaseURL: country,
      geoipASNDatabaseURL: asn,
      resolveClientHostname,
    } = await import('/src/store/settings.ts')
    const { beginBackendSession } = await import('/src/store/setup.ts')
    const { getReverseDNSHostname: hostname } = await import('/src/helper/reverse-dns.ts')
    const { driver } = await import('/src/assembly/driver/index.ts')
    const delay = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms))
    const ip = '192.0.2.123'
    const config = driver().config
    const saved = [geoIPChunkStore.getManifest, AsyncMMDBReader.open, config.queryDNS]
    const result = []
    try {
      let calls = 0
      let finish
      config.queryDNS = async () =>
        ++calls === 1
          ? new Promise((resolve) => {
              finish = resolve
            })
          : { Answer: [{ type: 12, data: 'client.' }] }
      resolveClientHostname.value = true
      hostname(ip)
      hostname(ip)
      beginBackendSession()
      finish(null)
      await delay()
      hostname(ip)
      await delay()
      result.push(calls, hostname(ip))
      geoIPChunkStore.getManifest = async () => ({ updatedAt: Date.now() })
      const late = []
      const record = {
        country: { names: { en: 'New', 'zh-CN': '新' } },
        autonomous_system_number: 42,
      }
      AsyncMMDBReader.open = async () => ({
        get: () => new Promise((resolve) => late.push(resolve)),
      })
      lookup(ip)
      await delay()
      country.value = 'https://example.invalid/country'
      asn.value = 'https://example.invalid/asn'
      AsyncMMDBReader.open = async () => ({ get: async () => record })
      await delay(900)
      lookup(ip)
      await delay()
      late.forEach((resolve) => resolve(null))
      await delay()
      result.push(late.length, lookup(ip).country, lookup(ip).asn)
      language.value = 'en-US'
      lookup(ip)
      await delay()
      result.push(lookup(ip).country)
      const savedURL = country.value
      country.value = 'https://example.invalid/temporary'
      country.value = savedURL
      let generation = 'old'
      let opens = 0
      geoIPChunkStore.getManifest = async () => ({ generation, updatedAt: Date.now() })
      AsyncMMDBReader.open = async () => {
        opens++
        const pinned = generation
        return {
          get: async (address) => {
            if (pinned !== generation) throw Error('Missing GeoIP database chunk')
            if (address.endsWith('.9')) return null
            return pinned === 'old'
              ? record
              : { country: { names: { en: 'Updated' } }, autonomous_system_number: 43 }
          },
        }
      }
      await delay(900)
      lookup(ip)
      await delay()
      result.push(lookup(ip).asn)
      generation = 'new'
      const ips = ['192.0.2.7', '192.0.2.8', '192.0.2.9']
      ips.forEach(lookup)
      await delay()
      result.push(opens, ...ips.map((address) => [lookup(address).country, lookup(address).asn]))
      return result
    } finally {
      ;[geoIPChunkStore.getManifest, AsyncMMDBReader.open, config.queryDNS] = saved
    }
  }
  assert.deepEqual(await page.evaluate(`(${checkCaches.toString()})()`), [
    2,
    'client',
    2,
    '新',
    '42',
    'New',
    '42',
    4,
    ['Updated', '43'],
    ['Updated', '43'],
    ['', ''],
  ])
  console.log(
    'IP sources, GeoIP staging, schema repair, reader recovery and PTR cancellation passed.',
  )

  await page.call('Emulation.setTouchEmulationEnabled', { enabled: true })
  const resize = (height) =>
    page.call('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height,
      screenWidth: 390,
      screenHeight: 844,
      deviceScaleFactor: 1,
      mobile: true,
    })
  await resize(844)
  await page.evaluate("location.hash = '#/proxies'")
  const search = 'document.querySelector(".page-tools .input input")'
  const dock = 'document.querySelector(".tab-bar")'
  const wait = async (condition) =>
    assert.notEqual(
      await waitFor(() => page.evaluate(condition), { timeout: 15000 }),
      null,
      condition,
    )
  try {
    await wait(`!!${search} && !!${dock}`)
  } catch (error) {
    console.log(
      'Dock setup diagnostics',
      await page.evaluate(`({
      hash: location.hash, width: innerWidth, height: innerHeight,
      active: localStorage.getItem('setup/active-uuid'),
      body: document.body.innerText.slice(0, 300),
      tools: !!document.querySelector('.page-tools'),
      home: !!document.querySelector('.home-page'),
      dock: !!document.querySelector('.tab-bar')
    })`),
    )
    throw error
  }
  const toolbar = await page.evaluate(`(() => {
    const app = document.querySelector('#app-content')
    const bar = document.querySelector('.page-tools')
    const grid = document.querySelector('.proxy-page-columns')
    const read = () => {
      const style = getComputedStyle(bar)
      return [style.backdropFilter, Number.parseFloat(style.backgroundColor.split('/')[1])]
    }
    const ordinary = read()
    app.classList.add('custom-background')
    const custom = read()
    app.classList.remove('custom-background')
    return [ordinary, custom, read(), getComputedStyle(grid).isolation]
  })()`)
  assert.deepEqual(toolbar, [
    ['blur(20px) saturate(1.8)', 0.4],
    ['blur(20px) saturate(1.8)', 0.8],
    ['blur(20px) saturate(1.8)', 0.4],
    'isolate',
  ])
  await page.evaluate(`${search}.focus()`)
  const checkDock = async (hidden) => {
    const state = await page.evaluate(`(async () => {
      const bar = ${dock}
      const { dockTop } = await import('/src/helper/padding-views.ts')
      return [bar.inert, getComputedStyle(bar).opacity, getComputedStyle(bar).pointerEvents,
        dockTop.value, document.activeElement === ${search}]
    })()`)
    assert.deepEqual(state, hidden ? [true, '0', 'none', 0, true] : [false, '1', 'auto', 70, true])
  }
  const sampleDock = async () => {
    const bar = document.querySelector('.tab-bar')
    const frames = []
    for (let i = 0; i < 10; i++) {
      await new Promise(requestAnimationFrame)
      const { top, bottom } = bar.getBoundingClientRect()
      const visible = Math.min(innerHeight, bottom) - Math.max(0, top)
      const clickable = [...bar.querySelectorAll('button')].every((button) => {
        const { x, y, width, height } = button.getBoundingClientRect()
        return button.contains(document.elementFromPoint(x + width / 2, y + height / 2))
      })
      frames.push([innerHeight, visible, clickable, getComputedStyle(bar).opacity])
    }
    return frames
  }
  await resize(776)
  const frames = await page.evaluate(`(${sampleDock.toString()})()`)
  assert.deepEqual(frames, Array(10).fill([776, 62, true, '1']))
  await checkDock(false)
  await resize(494)
  await wait(`getComputedStyle(${dock}).opacity === '0'`)
  await checkDock(true)
  await resize(844)
  await wait(`getComputedStyle(${dock}).opacity === '1'`)
  await checkDock(false)
  await page.evaluate(`Object.defineProperty(visualViewport, 'height', {configurable: true, value: 480})
    visualViewport.dispatchEvent(new Event('resize'))`)
  await wait(`getComputedStyle(${dock}).opacity === '0'`)
  await checkDock(true)
  await page.evaluate(`delete visualViewport.height
    visualViewport.dispatchEvent(new Event('resize'))`)
  await wait(`getComputedStyle(${dock}).opacity === '1'`)
  await checkDock(false)
  // Focus may leave before the layout viewport has recovered.
  await resize(494)
  await wait(`getComputedStyle(${dock}).opacity === '0'`)
  const restoredPadding = await page.evaluate(`(async () => {
    const { dockTop } = await import('/src/helper/padding-views.ts')
    const vue = await import(performance.getEntriesByType('resource').find((e) => e.name.includes('/deps/vue.js')).name)
    const values = [dockTop.value]
    const stop = vue.watch(dockTop, value => values.push(value), { flush: 'sync' })
    ${search}.blur()
    await new Promise(r => setTimeout(r, 300))
    stop()
    return [Math.min(...values), dockTop.value]
  })()`)
  assert.deepEqual(restoredPadding, [0, 70])
  await resize(844)
  await page.call('Emulation.setTouchEmulationEnabled', { enabled: false })
  await page.evaluate(
    `Object.defineProperty(navigator, 'maxTouchPoints', { configurable: true, value: 10 }); ${search}.focus()`,
  )
  await resize(494)
  await new Promise((r) => setTimeout(r, 350))
  await checkDock(false)
  await resize(844)
  await page.evaluate(`delete navigator.maxTouchPoints; ${search}.blur()`)
  console.log(
    'Dock visibility and spacing passed layout, visual viewport and touch-laptop changes.',
  )

  // Match Tailwind's desktop breakpoint without changing short landscape drawers.
  await page.call('Emulation.setTouchEmulationEnabled', { enabled: true })
  for (const [width, height, mobileNav, drawer] of [
    [767, 1000, true, true],
    [768, 1000, false, false],
    [769, 1000, false, false],
    [767, 1000, true, true],
    [844, 390, false, true],
    [390, 844, true, true],
  ]) {
    await page.call('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      screenWidth: width,
      screenHeight: height,
      deviceScaleFactor: 1,
      mobile: true,
    })
    await wait(`(async () => {
      const { isDrawer } = await import('/src/composables/use-dialog-state.ts')
      const { dockTop } = await import('/src/helper/padding-views.ts')
      return innerWidth === ${width} && innerHeight === ${height}
        && Boolean(${dock}) === ${mobileNav}
        && isDrawer.value === ${drawer}
        && dockTop.value === ${mobileNav ? 70 : 0}
    })()`)
  }
  console.log(
    'Responsive navigation, drawer mode and spacing passed breakpoint and rotation checks.',
  )

  await page.close()
  // Use a fresh document; the maintenance probes intentionally mutate settings/locale.
  const controlPage = await harness.openProxiesPage({
    viewport: { width: 390, height: 844, mobile: true },
    settings: { 'config/language': 'en-US', 'config/hidden-settings-items': '{}' },
  })
  assert.notEqual(await controlPage.waitForCards(1), null)
  const checkFloatingControls = async () => {
    const vue = await import(
      performance.getEntriesByType('resource').find((e) => e.name.includes('/deps/vue.js')).name
    )
    const { default: Dialog } = await import('/src/components/common/DialogWrapper.vue')
    const { default: Select } = await import('/src/components/common/SelectInput.vue')
    const { activeUuid, backendList } = await import('/src/store/setup.ts')
    const { language } = await import('/src/store/settings.ts')
    const initialLanguage = language.value
    const delay = (ms) => new Promise((r) => setTimeout(r, ms))
    const host = document.createElement('div')
    document.body.appendChild(host)
    const context = document.querySelector('#app').__vue_app__._context
    const initialBackends = backendList.value.slice()
    const initialUuid = activeUuid.value
    const model = vue.ref(true)
    const pick = vue.ref('one')
    const results = {}
    const render = (vnode) => {
      vnode.appContext = context
      vue.render(vnode, host)
    }
    const key = (element, value, extra = {}) =>
      element.dispatchEvent(
        new KeyboardEvent('keydown', { key: value, bubbles: true, cancelable: true, ...extra }),
      )
    try {
      backendList.value = [
        ...initialBackends,
        { ...initialBackends[0], uuid: 'other-test-backend' },
      ]
      render(
        vue.h({
          setup: () => () =>
            vue.h(
              Dialog,
              {
                modelValue: model.value,
                'onUpdate:modelValue': (value) => (model.value = value),
                title: 'Test',
              },
              {
                default: () =>
                  vue.h(Select, {
                    modelValue: pick.value,
                    'onUpdate:modelValue': (value) => (pick.value = value),
                    options: [
                      { value: 'one', label: 'One' },
                      { value: 'next', label: 'Next' },
                    ],
                  }),
              },
            ),
        }),
      )
      await delay(400)
      const trigger = document.querySelector('.modal-open [role="combobox"]')
      trigger.focus()
      trigger.click()
      await vue.nextTick()
      key(trigger, 'n')
      await vue.nextTick()
      results.keyboardGuard = activeUuid.value === initialUuid
      key(trigger, 'Escape')
      await vue.nextTick()
      results.escape = [model.value, trigger.getAttribute('aria-expanded')]
      trigger.click()
      await vue.nextTick()
      const box = trigger.closest('.modal-box')
      box.focus()
      key(box, 'Escape', { isComposing: true })
      await vue.nextTick()
      results.composingEscape = [model.value, trigger.getAttribute('aria-expanded')]
      key(box, 'Escape')
      await vue.nextTick()
      results.shiftedFocusEscape = [model.value, trigger.getAttribute('aria-expanded')]
      key(box, 'Escape')
      await delay(400)
      results.outerEscape = model.value
      vue.render(null, host)

      language.value = 'en-US'
      location.hash = '#/settings'
      await delay(650)
      const input = document.querySelector('input[type="search"][role="combobox"]')
      const initialHash = location.hash
      input.focus()
      input.value = 'proxy'
      input.dispatchEvent(new Event('input', { bubbles: true }))
      await delay(200)
      key(input, 'Enter', { isComposing: true })
      await vue.nextTick()
      results.ime = [location.hash === initialHash, input.getAttribute('aria-expanded')]
      // The visual viewport is smaller than the layout viewport and offset during a keyboard.
      Object.defineProperties(visualViewport, {
        height: { configurable: true, value: 270 },
        width: { configurable: true, value: 350 },
        offsetTop: { configurable: true, value: 40 },
        offsetLeft: { configurable: true, value: 12 },
      })
      visualViewport.dispatchEvent(new Event('resize'))
      await delay(180)
      const panel = document.querySelector('.floating-menu-panel')
      if (!panel.querySelector('[role="option"]')) {
        throw new Error('Settings search offers no results: ' + panel.innerText)
      }
      const rect = panel.getBoundingClientRect()
      results.visible =
        rect.left >= 20 - 1 && rect.right <= 354 + 1 && rect.top >= 48 - 1 && rect.bottom <= 302 + 1
      panel.scrollTop = panel.scrollHeight
      results.scrollable = panel.scrollHeight > panel.clientHeight && panel.scrollTop > 0
      key(input, 'Enter')
      const deadline = performance.now() + 3000
      do {
        const target = new URLSearchParams(location.hash.split('?')[1]).get('setting')
        results.route = location.hash !== initialHash && target === 'proxySettings.proxyFolderMode'
        results.closed = !document.querySelector('.floating-menu-panel')
        results.focused = document.activeElement?.id === 'setting-' + target
        if (results.route && results.closed && results.focused) break
        await delay(20)
      } while (performance.now() < deadline)
      return results
    } finally {
      vue.render(null, host)
      host.remove()
      for (const property of ['height', 'width', 'offsetTop', 'offsetLeft'])
        delete visualViewport[property]
      visualViewport.dispatchEvent(new Event('resize'))
      backendList.value = initialBackends
      activeUuid.value = initialUuid
      language.value = initialLanguage
    }
  }
  assert.deepEqual(await controlPage.evaluate(`(${checkFloatingControls.toString()})()`), {
    keyboardGuard: true,
    escape: [true, 'false'],
    composingEscape: [true, 'true'],
    shiftedFocusEscape: [true, 'false'],
    outerEscape: false,
    ime: [true, 'true'],
    visible: true,
    scrollable: true,
    route: true,
    closed: true,
    focused: true,
  })
  await controlPage.close()
  await checkThemeSettings(harness)
  console.log('Floating controls passed Escape, shortcut, IME and visual viewport checks.')
} finally {
  await harness.close()
  await server.close()
}

// Reproduce the long-running history, connection and viewport edge cases.
await import('./deep-maintenance.mjs')

await import('./history-concurrency.mjs')

await import('./history-cleanup.mjs')

// Guard mobile overlay ownership and settings search positioning.
await import('./panel-layer.mjs')
await import('./settings-mobile.mjs')

// Check desktop geometry and keyboard focus across normal and small windows.
await import('./desktop-ui.mjs')

// Keep desktop dialog geometry fixed while preserving the mobile sheet motion.
await import('./dialog-motion.mjs')

// Keep mobile rule lists responsive and preserve expanded state when rows recycle.
await import('./rules-virtualization.mjs')

// Ensure unsupported GPU initialization falls back without an unhandled rejection.
await import('./earth-fallback.mjs')

// Verify the production theme controls and footer geometry.
await import('./r11-visual.mjs')

// Verify the shared appearance mode control, accessibility and legacy first paint.
await import('./appearance-mode.mjs')

// Guard pending version badges and the shared hover design.
await import('./overview-polish.mjs')

// Keep folder management on the shared overlay without resizing the proxy grid.
await import('./folder-dialog.mjs')
