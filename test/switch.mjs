import assert from 'node:assert/strict'
import { waitFor } from './lib/cdp.mjs'
import { startHarness } from './lib/harness.mjs'
import { createMockServer } from './mock-server.mjs'

const harness = await startHarness({ groups: 2, nodes: 3, connections: 2 })
const second = await createMockServer({ groups: 5, nodes: 3, connections: 2 })
try {
  const page = await harness.openProxiesPage({ settings: { 'config/split-overview-page': 'true' } })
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
    body: JSON.stringify({
      rules: [rule('current.example')],
      versionInfo: { version: 'v2.0', core: 'Other', meta: true },
    }),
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
  // The compatibility driver also accepts unbranded version responses.
  await page.evaluate("location.hash='#/settings?section=backendSettings'")
  const checkBadge = async (raw, url = null) => {
    const selector = "document.querySelector('.settings-grid .backend-version')"
    assert.notEqual(
      await waitFor(
        () => page.evaluate(`${selector}?.textContent.trim() === ${JSON.stringify(raw)}`),
        { timeout: 6000 },
      ),
      null,
      raw,
    )
    assert.equal(await page.evaluate(`!!${selector}.querySelector('svg')`), false)
    assert.equal(
      await page.evaluate(
        `${selector}.closest('[id$=coreVersion]').previousElementSibling === null`,
      ),
      true,
    )
    assert.equal(await page.evaluate(`${selector}.closest('a')?.href ?? null`), url)
    assert.equal(
      await page.evaluate(`${selector}.parentElement.firstElementChild.closest('a')`),
      null,
    )
  }
  const releases = 'https://github.com/MetaCubeX/mihomo/releases'
  await checkBadge('v1.19.0', releases)
  const switchTo = async (id) => {
    await page.evaluate(`(() => {
      const frame = document.createElement('iframe')
      document.body.append(frame)
      frame.contentWindow.localStorage.setItem('setup/active-uuid', '${id}')
      frame.remove()
    })()`)
  }
  for (const [versionInfo, label, url, compact = versionInfo.version] of [
    [{ version: 'v1.19.36', meta: true }, 'Mihomo v1.19.36', releases],
    [{ version: 'alpha-abc', meta: true }, 'Mihomo alpha-abc', releases],
    [
      { version: 'alpha-smart-abc', meta: true },
      'Mihomo alpha-smart-abc',
      'https://github.com/vernesong/mihomo/releases',
    ],
    [{ version: 'v1.18', premium: false }, 'Clash v1.18'],
    [{ version: 'v1.19.36' }, 'v1.19.36'],
    [{ version: 'Mihomo v1.19.36', core: 'mihomo' }, 'Mihomo v1.19.36', releases, 'v1.19.36'],
    [{ version: 'custom-build', core: 'unknown' }, 'custom-build', undefined],
  ]) {
    await switchTo('second')
    await checkBadge('v2.0')
    await harness.setMockControl({ versionInfo })
    await switchTo('perf')
    await checkBadge(versionInfo.version, url)
    await page.evaluate("location.hash='#/overview'")
    assert.notEqual(
      await waitFor(
        () =>
          page.evaluate(
            `document.querySelector('.overview-heading-version')?.textContent.trim() === ${JSON.stringify(compact)} && document.querySelector('.overview-heading-version')?.getAttribute('aria-label') === ${JSON.stringify(label)}`,
          ),
        { timeout: 6000 },
      ),
      null,
      label,
    )
    assert.equal(
      await page.evaluate(
        "document.querySelectorAll('.overview-heading-version svg[aria-hidden=true]').length===1 && !document.querySelector('.overview-heading-version').closest('a')",
      ),
      true,
    )
    await page.evaluate("location.hash='#/settings?section=backendSettings'")
  }
  console.log('Backend labels and release links follow version metadata across sessions.')
} finally {
  await second.close()
  await harness.close()
}
