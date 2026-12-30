import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { waitFor } from './lib/cdp.mjs'
import { startHarness } from './lib/harness.mjs'

const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false } })
await server.listen()
const h = await startHarness({
  groups: 2,
  nodes: 3,
  connections: 0,
  appUrl: server.resolvedUrls.local[0].replace(/\/$/, ''),
})
const setup = async () => {
  const db = await import('/src/helper/indexeddb.ts')
  const store = await import('/src/store/conn-history.ts')
  await store.initAggregatedDataMap()
  const seed = async (id, bytes) => {
    const state = await db.loadConnectionHistory('perf')
    return db.appendConnectionHistory('perf', state.generation, [
      {
        id,
        observedAt: db.historyClock(),
        keys: {
          sourceIP: '192.0.2.1',
          destination: 'example.test',
          process: 'test',
          outbound: 'DIRECT',
          proxyGroup: 'DIRECT',
        },
        download: bytes,
        upload: 0,
      },
    ])
  }
  const set = (key, value) => {
    const oldValue = localStorage.getItem(key)
    localStorage.setItem(key, String(value))
    window.dispatchEvent(
      new StorageEvent('storage', {
        key,
        oldValue,
        newValue: String(value),
        storageArea: localStorage,
      }),
    )
  }
  const jump = (offset = 120000) => {
    const original = Date.now
    Date.now = () => original() + offset
    return () => {
      Date.now = original
    }
  }
  window.cleanupTest = { db, store, seed, set, jump }
}
try {
  const page = await h.openProxiesPage({ settings: { 'config/auto-connection-check': 'false' } })
  await page.evaluate(`(${setup.toString()})()`)
  await page.evaluate("cleanupTest.seed('before',120)")
  const original = await page.evaluate("cleanupTest.db.loadConnectionHistory('perf')")
  // Simulate a browser left open on another route: no history-card mount,
  // no reload and no visibility event. The real periodic check must run.
  await page.evaluate(
    `(()=>{const {set,jump}=cleanupTest;window.restoreClock=jump();set('cache/connection-history-stats-start-time',Date.now()-31*86400000)})()`,
  )
  const elapsed = await waitFor(
    () =>
      page.evaluate(
        "(async()=>{const s=await cleanupTest.db.loadConnectionHistory('perf');return s.snapshot.sourceIP.length===0})()",
      ),
    { timeout: 12000 },
  )
  console.log('Resident page cleanup elapsed:', elapsed, 'generation before:', original.generation)
  assert.notEqual(elapsed, null)
  const after = await page.evaluate("cleanupTest.db.loadConnectionHistory('perf')")
  assert.equal(after.generation, original.generation + 1)
  await page.evaluate('restoreClock()')
  assert.equal(await page.evaluate('cleanupTest.store.autoCleanupInterval.value'), 'month')
  // Never remains an explicit opt-out even if the cached period is overdue.
  await page.evaluate(
    `(async()=>{const {store,seed,jump}=cleanupTest;store.autoCleanupInterval.value='never';await seed('never',11);window.restoreClock=jump(240000);store.historyStartTime.value=Date.now()-120*86400000})()`,
  )
  await new Promise((resolve) => setTimeout(resolve, 5500))
  const retained = await page.evaluate("cleanupTest.db.loadConnectionHistory('perf')")
  assert.equal(retained.generation, after.generation)
  assert.equal(retained.snapshot.sourceIP[0].download, 11)
  await page.evaluate('restoreClock()')
  console.log('Never retained overdue history; default Month unchanged')
  // A late automatic request must not clear a newer record after another tab
  // already completed the same scheduled cleanup.
  const other = await h.openProxiesPage({ settings: { 'config/auto-connection-check': 'false' } })
  await other.evaluate(`(${setup.toString()})()`)
  const old = await page.evaluate(
    `(async()=>{const req=indexedDB.open('connection-history',1);const db=await new Promise((resolve,reject)=>{req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)});const tx=db.transaction('connection-history','readwrite');const s=tx.objectStore('connection-history');const r=s.get('__clear-generation__');r.onsuccess=()=>s.put({key:'__clear-generation__',value:{...r.result.value,cleanupAt:Date.now()-31*86400000}});await new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error)});db.close();return Date.now()-30*86400000})()`,
  )
  const cleared = await page.evaluate(`cleanupTest.db.clearConnectionHistoryFromIndexedDB(${old})`)
  assert.equal(cleared.cleared, true)
  await other.evaluate("cleanupTest.seed('new-after-clear',7)")
  const skipped = await other.evaluate(`cleanupTest.db.clearConnectionHistoryFromIndexedDB(${old})`)
  assert.equal(skipped.cleared, false)
  assert.equal(skipped.generation, cleared.generation)
  assert.equal(
    (await page.evaluate("cleanupTest.db.loadConnectionHistory('perf')")).snapshot.sourceIP[0]
      .download,
    7,
  )
  console.log('Two tabs: stale auto-cleanup deadline could not delete post-clear records')
  await other.close()
  const beforeManual = await page.evaluate("cleanupTest.db.loadConnectionHistory('perf')")
  await page.evaluate('cleanupTest.store.clearConnectionHistory()')
  const manual = await page.evaluate("cleanupTest.db.loadConnectionHistory('perf')")
  assert.equal(manual.generation, beforeManual.generation + 1)
  assert.equal(manual.snapshot.sourceIP.length, 0)
  assert.equal(await page.evaluate('cleanupTest.store.historyStartTime.value'), manual.cleanupAt)
  console.log('Manual clear works under Never and updates the shared start time')
  await page.close()
} finally {
  await h.close()
  await server.close()
}
