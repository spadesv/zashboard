import assert from 'node:assert/strict'
import { isNewerRevision, isNewerStableCore } from '../src/helper/revision.ts'
import { waitFor } from './lib/cdp.mjs'
import { startHarness } from './lib/harness.mjs'

for (const tag of ['v3.31.0-r1', 'v3.31.0-r2', 'v3.30.0-r99', 'v3.30.0', 'unknown', null]) {
  assert.equal(isNewerRevision('3.31.0-r2', tag), false)
}
assert.equal(isNewerRevision('3.31.0-r2', 'v3.31.0-r10'), true)
assert.equal(isNewerRevision('3.31.0-r10', 'v3.32.0-r1'), true)

for (const tag of ['v1.19.9', 'v1.19.10', 'v1.20.0-beta', null]) {
  assert.equal(isNewerStableCore('v1.19.10', tag), false)
}
assert.equal(isNewerStableCore('v1.19.9', 'v1.19.10'), true)
const harness = await startHarness({ groups: 5, nodes: 5, connections: 2 })
try {
  const page = await harness.openProxiesPage()
  await harness.setMockControl({
    providerFailure: true,
    rules: [{ type: 'Domain', payload: 'revision.example', proxy: 'DIRECT', size: 1 }],
  })
  await page.call('Page.addScriptToEvaluateOnNewDocument', {
    source: `
    localStorage.setItem('config/auto-upgrade','true')
    localStorage.setItem('config/check-upgrade-core','true')
    Object.keys(localStorage).filter(k=>k.startsWith('cache/')).forEach(k=>localStorage.removeItem(k))
    window.eventsSeen = []
    const original = window.fetch
    window.fetch = (url,...args) => {
      if(!String(url).startsWith('https://api.github.com/')) return original(url,...args)
      eventsSeen.push(url)
      if(url.includes('/mihomo/')) return new Promise(()=>{})
      return Promise.resolve(Response.json({tag_name:'v3.30.0'}))
    }
    const open = XMLHttpRequest.prototype.open
    XMLHttpRequest.prototype.open = function(method,url,...args){
      eventsSeen.push(new URL(url,location.href).pathname)
      return open.call(this,method,url,...args)
    }
    window.WebSocket = class extends WebSocket {
      constructor(url,...args){super(url,...args);eventsSeen.push(new URL(url).pathname)}
    }
    addEventListener('unhandledrejection',e=>eventsSeen.push('error:'+e.reason))
  `,
  })
  await page.reload()
  assert.notEqual(
    await waitFor(() => page.evaluate("window.eventsSeen?.includes('/traffic')"), {
      timeout: 5000,
    }),
    null,
  )
  assert.notEqual(await page.waitForCards(1, 5000), null)
  await page.evaluate("location.hash='#/rules'")
  assert.notEqual(
    await waitFor(() => page.evaluate("document.body.innerText.includes('revision.example')"), {
      timeout: 5000,
    }),
    null,
  )
  const events = await page.evaluate('eventsSeen')
  console.log(events)
  assert.ok(events.includes('https://api.github.com/repos/spadesv/zashboard/releases/latest'))
  assert.ok(events.some((url) => url.includes('/mihomo/')))
  assert.ok(!events.includes('/upgrade/ui'))
  assert.ok(!events.some((event) => event.startsWith('error:')))
} finally {
  await harness.close()
}
