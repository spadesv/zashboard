import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { sleep, waitFor } from './lib/cdp.mjs'
import { startHarness } from './lib/harness.mjs'

const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false } })
await server.listen()
const harness = await startHarness({
  groups: 4,
  nodes: 5,
  connections: 3,
  appUrl: server.resolvedUrls.local[0].replace(/\/$/, ''),
})
const until = async (page, expr, timeout = 10000) =>
  assert.notEqual(await waitFor(() => page.evaluate(expr), { timeout }), null, expr)
try {
  await harness.setMockControl({
    connectionLimit: 1,
    connectionSources: ['192.168.1.2', '192.168.1.3', '192.168.1.4'],
  })
  const page = await harness.openProxiesPage({
    viewport: { width: 390, height: 844, mobile: true },
    settings: { 'config/language': 'en-US', 'config/auto-connection-check': 'false' },
  })
  const evalFn = (fn) => page.evaluate(`(${fn.toString()})()`)
  await page.evaluate("location.hash='#/connections'")
  await until(
    page,
    "document.querySelector('.page-tools') && document.body.innerText.includes('example-0.com')",
  )
  await evalFn(async () => {
    const { sourceIPFilter } = await import('/src/store/connections.ts')
    const { isPaused } = await import('/src/assembly/connections.ts')
    sourceIPFilter.value = ['192.168.1.2']
    isPaused.value = true
  })
  await harness.setMockControl({ connectionLimit: 2 })
  await sleep(1350)
  // The toolbar X button is the last circle control in the action row.
  await page.evaluate(
    `[...document.querySelectorAll('.page-tools button.btn-circle.btn-sm')].find(b=>b.querySelector('path[d="M6 18 18 6M6 6l12 12"]')).click()`,
  )
  assert.notEqual(await waitFor(() => harness.mock.counters.connectionDeletes.length === 1), null)
  assert.deepEqual(harness.mock.counters.connectionDeletes, ['/connections/conn-0'])
  console.log('Filtered close while paused targets only displayed IDs')
  await harness.setMockControl({ connectionLimit: 0 })
  await sleep(1300)
  await evalFn(async () => {
    const { isPaused, closedBatch } = await import('/src/assembly/connections.ts')
    if (closedBatch.value.length !== 2) throw Error('Closed events lost while paused')
    isPaused.value = false
  })
  await until(page, "document.body.innerText.includes('Active')")
  await harness.setMockControl({ connectionLimit: 2 })
  await sleep(1200)
  await evalFn(async () => {
    const { sourceIPLabelList } = await import('/src/store/settings.ts')
    const { getIPLabelFromMap } = await import('/src/helper/source-ip.ts')
    sourceIPLabelList.value = [
      { key: 'fd00::/8', label: 'IPv6' },
      { key: '192.168.0.0/16', label: 'First' },
    ]
    await new Promise((r) => setTimeout(r, 50))
    if (getIPLabelFromMap('192.168.1.2') !== 'First') throw Error('Mixed CIDR failed')
    sourceIPLabelList.value = [{ key: '192.168.0.0/16', label: 'Second' }]
    await new Promise((r) => setTimeout(r, 50))
    if (getIPLabelFromMap('192.168.1.2') !== 'Second') throw Error('Label failed')
  })
  await until(
    page,
    "Array.from(document.querySelectorAll('.page-tools button[role=combobox]')).some(e=>e.textContent.includes('Second'))",
  )
  console.log('Mixed CIDR and live filter labels passed')
  // Persist a baseline, open a second independent tab, clear from A, then write new data from B.
  const setupHistory = async () => {
    const h = await import('/src/store/conn-history.ts')
    const db = await import('/src/helper/indexeddb.ts')
    const make = (n, bytes) => ({
      id: 'test-' + n,
      metadata: {
        network: 'tcp',
        sourceIP: '192.0.2.1',
        host: 'example.test',
        destinationIP: '1.1.1.1',
        process: 'test',
      },
      download: bytes,
      upload: 0,
      chains: ['DIRECT'],
      start: new Date().toISOString(),
      rule: 'Match',
    })
    const forceFlush = () => {
      Object.defineProperty(document, 'hidden', { configurable: true, value: true })
      document.dispatchEvent(new Event('visibilitychange'))
      Object.defineProperty(document, 'hidden', { configurable: true, value: false })
      document.dispatchEvent(new Event('visibilitychange'))
      delete document.hidden
    }
    window.historyTest = { h, db, make, forceFlush }
  }
  await evalFn(setupHistory)
  await page.evaluate('historyTest.forceFlush()')
  await until(
    page,
    "(async()=>{const r=await historyTest.db.loadConnectionHistory('perf');return r.snapshot.sourceIP.reduce((sum,item)=>sum+item.count,0)===2})()",
  )
  console.log('Paused closed events persisted: 2')
  await page.evaluate(
    '(async()=>{const {h,make,forceFlush}=historyTest;await h.clearConnectionHistory();h.saveConnectionHistory([make(1,120)]);forceFlush()})()',
  )
  await until(
    page,
    "(async()=>{const r=await historyTest.db.loadConnectionHistory('perf');return r.snapshot.sourceIP?.[0]?.download===120})()",
  )
  const other = await harness.openProxiesPage({
    settings: { 'config/auto-connection-check': 'false' },
  })
  await other.evaluate(`(${setupHistory.toString()})()`)
  await other.evaluate('historyTest.h.initAggregatedDataMap()')
  const baseline = await other.evaluate(
    'historyTest.h.aggregatedDataMap.value.sourceIP[0].download',
  )
  assert.equal(baseline, 120)
  await page.evaluate('historyTest.h.clearConnectionHistory()')
  await until(other, 'historyTest.h.aggregatedDataMap.value.sourceIP.length===0')
  await other.evaluate(
    '(()=>{const {h,make,forceFlush}=historyTest;h.saveConnectionHistory([make(2,7)]);forceFlush()})()',
  )
  await until(
    page,
    "(async()=>{const r=await historyTest.db.loadConnectionHistory('perf');return r.snapshot.sourceIP?.[0]?.download===7})()",
  )
  const generationTest = await page.evaluate(
    `(async()=>{const {db}=historyTest;const old=await db.loadConnectionHistory('perf');await db.clearConnectionHistoryFromIndexedDB();return (await db.appendConnectionHistory('perf',old.generation,[{id:'stale',observedAt:0,keys:{sourceIP:'192.0.2.1',destination:'example.test',process:'test',outbound:'DIRECT',proxyGroup:'DIRECT'},download:7,upload:0}])).accepted})()`,
  )
  assert.equal(generationTest, false)
  console.log('Two tabs clear/rewrite: 120 -> 0 -> 7, stale transaction rejected')
  await other.close()
  // Real Chromium IDB failure and object collection. Keep only WeakRefs.
  await page.evaluate(
    `(async()=>{const {h,make}=historyTest;const original=IDBFactory.prototype.open;IDBFactory.prototype.open=function(...args){if(args[0]==='connection-history')throw new DOMException('blocked','UnknownError');return original.apply(this,args)};try{await h.initAggregatedDataMap();window.refs=[];for(let batch=0;batch<3;batch++){const list=Array.from({length:5000},(_,i)=>make(batch*5000+i,1));refs.push(...list.map(c=>new WeakRef(c)));h.saveConnectionHistory(list)}}finally{IDBFactory.prototype.open=original}})()`,
  )
  await page.call('HeapProfiler.collectGarbage')
  const survivors = await page.evaluate('refs.filter(r=>r.deref()).length')
  assert.equal(survivors, 0)
  console.log('Storage failure: 15000 original connection objects collected')
  await page.evaluate('historyTest.forceFlush()')
  await until(
    page,
    "(async()=>{const r=await historyTest.db.loadConnectionHistory('perf');return r.snapshot.sourceIP.length===0})()",
  )
  const labelResults = await evalFn(async () => {
    const { driver } = await import('/src/assembly/driver/index.ts')
    const { sourceIPLabelList } = await import('/src/store/settings.ts')
    const { initLogs, stopLogs, logs } = await import('/src/assembly/logs.ts')
    const original = driver().logs.subscribe
    let consume
    driver().logs.subscribe = (_level, handler) => {
      consume = handler
      return { close() {} }
    }
    try {
      sourceIPLabelList.value = [{ key: '10.0.0.1', label: 'Router' }]
      initLogs()
      consume(
        ['10.0.0.1', '110.0.0.1', '210.0.0.1'].map((ip) => ({
          payload: ip + ':443',
          type: 'info',
        })),
      )
      await new Promise((r) => setTimeout(r, 50))
      return logs.value.map((l) => l.payload)
    } finally {
      stopLogs()
      driver().logs.subscribe = original
      initLogs()
    }
  })
  assert.deepEqual(labelResults, ['210.0.0.1:443', '110.0.0.1:443', '10.0.0.1 (Router) :443'])
  console.log('Exact IPv4 log label passed')
  const latencyResults = await evalFn(async () => {
    const { default: ConnectionStatus } =
      await import('/src/components/overview/ConnectionStatus.vue')
    const { baiduLatency, cloudflareLatency, githubLatency, youtubeLatency } =
      await import('/src/helper/overview.ts')
    const vue = await import(
      performance.getEntriesByType('resource').find((e) => e.name.includes('/deps/vue.js')).name
    )
    const desc = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src')
    let hold = true
    const old = []
    Object.defineProperty(HTMLImageElement.prototype, 'src', {
      ...desc,
      set(value) {
        if (!String(value).includes('favicon.ico')) return desc.set.call(this, value)
        if (hold) old.push(this)
        else queueMicrotask(() => this.onload?.(new Event('load')))
      },
    })
    const mount = () => {
      const target = document.createElement('div')
      document.body.appendChild(target)
      const vnode = vue.h(ConnectionStatus)
      vnode.appContext = document.querySelector('#app').__vue_app__._context
      vue.render(vnode, target)
      target.querySelector('button').click()
      return () => {
        vue.render(null, target)
        target.remove()
      }
    }
    try {
      const closeOld = mount()
      await vue.nextTick()
      closeOld()
      hold = false
      const closeNew = mount()
      await new Promise((r) => setTimeout(r, 50))
      for (const img of old) img.onload?.(new Event('load'))
      await vue.nextTick()
      const counts = [baiduLatency, cloudflareLatency, githubLatency, youtubeLatency].map(
        (r) => r.value.length,
      )
      closeNew()
      return {
        counts,
        old: old.length,
        detached: old.every((i) => !i.isConnected && i.onload === null),
      }
    } finally {
      Object.defineProperty(HTMLImageElement.prototype, 'src', desc)
    }
  })
  assert.deepEqual(latencyResults, { counts: [10, 10, 10, 10], old: 4, detached: true })
  console.log('Overview latency route remount: 4 x 10 samples, old images detached')
  // Real WebSocket handshakes with shortened library reconnect backoff only.
  await harness.setMockControl({ trafficFailure: true })
  const trafficBefore = harness.mock.counters.trafficStreams
  await page.evaluate(
    `(async()=>{const {createClashWebSocket}=await import('/src/api/clash.ts');const timer=window.setTimeout;window.setTimeout=function(fn,delay,...args){if(String(fn).includes('self.open(true)')) delay=10;return timer.call(this,fn,delay,...args)};window.restoreTimer=()=>{window.setTimeout=timer};window.testTraffic=createClashWebSocket('traffic')})()`,
  )
  assert.notEqual(
    await waitFor(() => harness.mock.counters.trafficStreams >= trafficBefore + 13, {
      timeout: 20000,
    }),
    null,
  )
  await sleep(500)
  const exhausted = harness.mock.counters.trafficStreams
  assert.equal(exhausted - trafficBefore, 13)
  await sleep(300)
  assert.equal(harness.mock.counters.trafficStreams, exhausted)
  console.log('Exhausted attempts', exhausted - trafficBefore)
  await harness.setMockControl({ trafficFailure: false })
  await page.evaluate(
    "Object.defineProperty(document,'hidden',{configurable:true,value:false});document.dispatchEvent(new Event('visibilitychange'));delete document.hidden;window.dispatchEvent(new Event('online'))",
  )
  await until(page, 'testTraffic.data.value?.down===5000000')
  assert.equal(harness.mock.counters.trafficStreams, exhausted + 1)
  await page.evaluate('testTraffic.close();restoreTimer()')
  console.log('Exhausted stream recovered on visibility/online, exactly one new handshake')
  // Narrow, enlarged text: inputs and buttons have a real hit area.
  await page.call('Emulation.setDeviceMetricsOverride', {
    width: 320,
    height: 568,
    deviceScaleFactor: 1,
    mobile: true,
  })
  await page.call('Page.setFontSizes', { fontSizes: { standard: 20, fixed: 20 } })
  await evalFn(async () => {
    const { language } = await import('/src/store/settings.ts')
    language.value = 'ru-RU'
  })
  for (const route of ['connections', 'proxies']) {
    await page.evaluate(`location.hash='#/${route}'`)
    await sleep(500)
    const geometry = await page.evaluate(
      `(()=>{const bar=document.querySelector('.page-tools');const visible=e=>e.getBoundingClientRect().width>0&&e.getBoundingClientRect().height>0;return { buttons:[...bar.querySelectorAll('button')].filter(visible).every(e=>{const r=e.getBoundingClientRect();return r.left>=-1&&r.right<=innerWidth+1}), inputs:[...bar.querySelectorAll('input')].map(e=>e.clientWidth)}})()`,
    )
    assert.equal(geometry.buttons, true, route)
    assert(
      geometry.inputs.length && geometry.inputs.every((w) => w >= 48),
      JSON.stringify(geometry),
    )
    console.log(route, geometry)
  }
  const versionError = await page.evaluate(
    `(async()=>{const {h,make}=historyTest;const req=indexedDB.open('connection-history',2);await new Promise((resolve,reject)=>{req.onsuccess=()=>{req.result.close();resolve()};req.onerror=()=>reject(req.error)});await h.initAggregatedDataMap();h.saveConnectionHistory([make(15001,11)]);return true})()`,
  )
  assert.equal(versionError, true)
  console.log('Real IndexedDB VersionError degrades without throwing')
  await page.close()
} finally {
  await harness.close()
  await server.close()
}
