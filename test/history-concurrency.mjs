import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { waitFor } from './lib/cdp.mjs'
import { startHarness } from './lib/harness.mjs'

const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false } })
await server.listen()
const harness = await startHarness({
  groups: 2,
  nodes: 3,
  connections: 0,
  appUrl: server.resolvedUrls.local[0].replace(/\/$/, ''),
})
const prepare = async () => {
  const h = await import('/src/store/conn-history.ts')
  const db = await import('/src/helper/indexeddb.ts')
  const make = (id, ip, bytes, upload = 0) => ({
    id,
    metadata: {
      network: 'tcp',
      sourceIP: ip,
      host: 'example.test',
      destinationIP: '1.1.1.1',
      process: 'test',
    },
    download: bytes,
    upload,
    chains: ['DIRECT'],
    start: '2026-12-29T12:00:00Z',
    rule: 'Match',
  })
  const flush = () => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true })
    document.dispatchEvent(new Event('visibilitychange'))
    delete document.hidden
  }
  const stored = async () =>
    (await db.loadConnectionHistory('perf')).snapshot.sourceIP
      .map(({ key, download, upload, count }) => ({ key, download, upload, count }))
      .sort((a, b) => a.key.localeCompare(b.key))
  window.historyTest = { h, db, make, flush, stored }
  await h.initAggregatedDataMap()
}
const until = async (page, expr, timeout = 3000) =>
  assert.notEqual(await waitFor(() => page.evaluate(expr), { timeout }), null, expr)
const failures = []
try {
  const a = await harness.openProxiesPage({ settings: { 'config/auto-connection-check': 'false' } })
  await a.evaluate(`(${prepare.toString()})()`)
  await a.evaluate('historyTest.h.clearConnectionHistory()')
  const b = await harness.openProxiesPage({ settings: { 'config/auto-connection-check': 'false' } })
  await b.evaluate(`(${prepare.toString()})()`)
  // Each page has one unique ID and sees a shared connection at different totals.
  const saveA =
    "(()=>{const {h,make,flush}=historyTest;h.saveConnectionHistory([make('a','192.0.2.1',120),make('share','192.0.2.2',20,3)]);flush()})()"
  const saveB =
    "(()=>{const {h,make,flush}=historyTest;h.saveConnectionHistory([make('b','192.0.2.3',7),make('share','192.0.2.2',30,2)]);flush()})()"
  await a.evaluate(saveA)
  await until(
    a,
    '(async()=>{const x=await historyTest.stored();return x.length===2 && x[0].download===120})()',
  )
  await b.evaluate(saveB)
  await until(
    a,
    "(async()=>{const x=await historyTest.stored();return x.some(i=>i.key==='192.0.2.3')})()",
  )
  const actual = await a.evaluate('historyTest.stored()')
  const expected = [
    { key: '192.0.2.1', download: 120, upload: 0, count: 1 },
    { key: '192.0.2.2', download: 30, upload: 3, count: 1 },
    { key: '192.0.2.3', download: 7, upload: 0, count: 1 },
  ]
  console.log('Concurrent stored:', actual)
  try {
    assert.deepEqual(actual, expected)
  } catch (e) {
    failures.push(e.message)
  }
  // Simultaneous writes, including a duplicated connection; neither data set can replace the other.
  await Promise.all([
    a.evaluate(
      "(()=>{const {h,make,flush}=historyTest;h.saveConnectionHistory([make('a2','192.0.2.5',11),make('share','192.0.2.2',35,3)]);flush()})()",
    ),
    b.evaluate(
      "(()=>{const {h,make,flush}=historyTest;h.saveConnectionHistory([make('b2','192.0.2.6',13),make('share','192.0.2.2',32,5)]);flush()})()",
    ),
  ])
  await until(
    a,
    "(async()=>{const x=await historyTest.stored();return x.length===5 && x.find(i=>i.key==='192.0.2.2')?.download===35 && x.find(i=>i.key==='192.0.2.2')?.upload===5})()",
  )
  assert.deepEqual(
    (await a.evaluate('historyTest.stored()')).map((x) => x.count),
    [1, 1, 1, 1, 1],
  )
  await b.close()
  const reloaded = await harness.openProxiesPage({
    settings: { 'config/auto-connection-check': 'false' },
  })
  await reloaded.evaluate(`(${prepare.toString()})()`)
  const duplicate = await reloaded.evaluate(
    `(async()=>{const {db}=historyTest;const state=await db.loadConnectionHistory('perf');return await db.appendConnectionHistory('perf',state.generation,[{id:'share',observedAt:db.historyClock(),keys:{sourceIP:'192.0.2.2',destination:'example.test',process:'test',outbound:'DIRECT',proxyGroup:'DIRECT'},download:33,upload:4}])})()`,
  )
  assert.equal(duplicate.changed, false)
  assert.equal(duplicate.snapshot.sourceIP.find((x) => x.key === '192.0.2.2').count, 1)
  console.log('Simultaneous saves and durable duplicate after reload passed')
  // Clear one tab while the other has a pre-clear event in its buffer.
  await reloaded.evaluate(
    "(()=>{const {h,make}=historyTest;h.saveConnectionHistory([make('pre-clear','192.0.2.9',99)])})()",
  )
  await a.evaluate('historyTest.h.clearConnectionHistory()')
  await until(reloaded, 'historyTest.h.aggregatedDataMap.value.sourceIP.length===0')
  await reloaded.evaluate(
    "(()=>{const {h,make,flush}=historyTest;h.saveConnectionHistory([make('post-clear','192.0.2.8',8)]);flush()})()",
  )
  await until(
    a,
    "(async()=>{const x=await historyTest.stored();return x.length===1 && x[0].key==='192.0.2.8'&&x[0].download===8})()",
  )
  console.log('Clear during a queued write preserves only subsequent events')
  await reloaded.close()
  await a.evaluate('historyTest.h.clearConnectionHistory()')
  // Delay the real IDB open success callback so save occurs before init is ready.
  await a.evaluate(`(async()=>{
    const {h,make,flush}=historyTest;
    const orig=IDBFactory.prototype.open;
    IDBFactory.prototype.open=function(...args){
      const request=orig.apply(this,args);
      if(args[0]==='connection-history'){
        Object.defineProperty(request,'onsuccess',{configurable:true,set(handler){
          request.addEventListener('success',event=>setTimeout(()=>handler.call(request,event),250),{once:true})
        }})
      }
      return request
    }
    try {const loading=h.initAggregatedDataMap(); h.saveConnectionHistory([make('during','192.0.2.4',19)]);flush();await loading}
    finally {IDBFactory.prototype.open=orig}
  })()`)
  const latency = await waitFor(
    () =>
      a.evaluate(
        "(async()=>{const x=await historyTest.stored();return x.some(i=>i.key==='192.0.2.4'&&i.download===19)})()",
      ),
    { timeout: 2500 },
  )
  console.log('Save during initialization, delay after ready:', latency)
  if (latency === null) failures.push('Save during initialization not flushed after readiness')
  const atomic = await a.evaluate(`(async()=>{
    const {db}=historyTest; const before=await db.loadConnectionHistory('perf');
    const event={id:'atomic',observedAt:db.historyClock(),keys:{sourceIP:'192.0.2.7',destination:'example.test',process:'test',outbound:'DIRECT',proxyGroup:'DIRECT'},download:41,upload:2};
    const put=IDBObjectStore.prototype.put;
    let rejected=false;
    IDBObjectStore.prototype.put=function(...args){
      const request=put.apply(this,args);
      if(String(args[0]?.key).startsWith('__history-event__:')) request.addEventListener('success',()=>this.transaction.abort(),{once:true});
      return request
    };
    try {await db.appendConnectionHistory('perf',before.generation,[event])}
    catch{rejected=true}
    finally{IDBObjectStore.prototype.put=put}
    const rollback=await db.loadConnectionHistory('perf');
    const saved=await db.appendConnectionHistory('perf',before.generation,[event]);
    const duplicate=await db.appendConnectionHistory('perf',before.generation,[event]);
    return {rejected,unchanged:JSON.stringify(rollback.snapshot)===JSON.stringify(before.snapshot),count:saved.snapshot.sourceIP.find(i=>i.key==='192.0.2.7').count,duplicateChanged:duplicate.changed}
  })()`)
  assert.deepEqual(atomic, { rejected: true, unchanged: true, count: 1, duplicateChanged: false })
  console.log('Aborted transaction rolls back ledger and aggregates; retry counts once')
  // Change backends while the prior page has a pending closed connection.
  await a.evaluate(
    `(async()=>{const {h,make}=historyTest;const {backendList,activeUuid}=await import('/src/store/setup.ts');h.saveConnectionHistory([make('old-backend','192.0.2.10',10)]);backendList.value=[...backendList.value,{...backendList.value[0],uuid:'history-second',label:'history-second'}];activeUuid.value='history-second';await Promise.resolve();h.saveConnectionHistory([make('new-backend','192.0.2.11',11)]);historyTest.flush()})()`,
  )
  await until(
    a,
    "(async()=>{const {db}=historyTest;const x=await db.loadConnectionHistory('perf');const y=await db.loadConnectionHistory('history-second');return x.snapshot.sourceIP.some(i=>i.key==='192.0.2.10')&&y.snapshot.sourceIP.some(i=>i.key==='192.0.2.11')&&!x.snapshot.sourceIP.some(i=>i.key==='192.0.2.11')&&!y.snapshot.sourceIP.some(i=>i.key==='192.0.2.10')})()",
  )
  console.log('Backend switch preserves and isolates pending histories')
  await a.close()
  assert.deepEqual(failures, [])
} finally {
  await harness.close()
  await server.close()
}
