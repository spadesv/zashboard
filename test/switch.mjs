import assert from 'node:assert/strict'
import { waitFor } from './lib/cdp.mjs'
import { startHarness } from './lib/harness.mjs'
import { createMockServer } from './mock-server.mjs'

const harness = await startHarness({ groups: 2, nodes: 3, connections: 2 })
const second = await createMockServer({ groups: 5, nodes: 3, connections: 2 })
try {
  const page = await harness.openProxiesPage()
  await page.evaluate(`(() => {
    const [first] = JSON.parse(localStorage.getItem('setup/api-list'))
    localStorage.setItem('setup/api-list', JSON.stringify([
      first,
      {...first,uuid:'other',type:'unsupported',label:'unsupported'},
      {...first,uuid:'second',label:'second',port:'${second.port}'}
    ]))
  })()`)
  await page.call('Page.addScriptToEvaluateOnNewDocument', {
    source: `
      window.streams = []
      window.WebSocket = class extends WebSocket {
        constructor(url,...args){
          super(url,...args)
          if(new URL(url).pathname === '/traffic') streams.push(this)
        }
      }
    `,
  })
  const rule = (payload) => ({ type: 'Domain', payload, proxy: 'DIRECT', size: 1 })
  await harness.setMockControl({ rules: [rule('old.example')], ruleDelayMs: 1200 })
  await fetch(second.url + '/__mock/control', {
    method: 'POST',
    body: JSON.stringify({ rules: [rule('current.example')] }),
  })
  await page.reload()
  const verify = async (id, count) => {
    assert.notEqual(
      await waitFor(
        async () =>
          (await page.evaluate(`localStorage.getItem('setup/active-uuid') === '${id}'`)) &&
          (await page.groupCardCount()) === count,
        { timeout: 15000 },
      ),
      null,
      id,
    )
    console.log(id, count)
  }
  await verify('perf', 3)
  assert.notEqual(await waitFor(() => page.evaluate('streams[0]?.readyState===1')), null)
  await page.evaluate('streams[0].close()')
  assert.notEqual(await waitFor(() => page.evaluate('streams[0].readyState===3')), null)
  for (const [key, id, count] of [
    ['n', 'second', 6],
    ['p', 'perf', 3],
  ]) {
    await page.call('Input.dispatchKeyEvent', {
      type: 'keyDown',
      key,
      code: 'Key' + key.toUpperCase(),
    })
    await page.call('Input.dispatchKeyEvent', {
      type: 'keyUp',
      key,
      code: 'Key' + key.toUpperCase(),
    })
    await verify(id, count)
    if (id === 'second') {
      await page.evaluate("location.hash='#/rules'")
      assert.notEqual(
        await waitFor(() => page.evaluate("document.body.innerText.includes('current.example')")),
        null,
      )
      await new Promise((resolve) => setTimeout(resolve, 1600))
      assert.equal(
        await page.evaluate(
          "document.body.innerText.includes('current.example') && !document.body.innerText.includes('old.example')",
        ),
        true,
      )
      await page.evaluate("location.hash='#/proxies'")
      await verify(id, count)
      assert.deepEqual(await page.evaluate('streams.map(s=>s.readyState)'), [3, 1])
    }
  }
  assert.equal(await page.evaluate("JSON.parse(localStorage.getItem('setup/api-list')).length"), 3)
} finally {
  await second.close()
  await harness.close()
}
