import assert from 'node:assert/strict'
import { sleep, waitFor } from './lib/cdp.mjs'
import { startHarness } from './lib/harness.mjs'

const harness = await startHarness({ groups: 4, nodes: 5, connections: 5 })
try {
  const page = await harness.openProxiesPage({
    viewport: { width: 430, height: 932, mobile: true },
    settings: {
      'config/language': 'en-US',
      'config/split-overview-page': 'true',
      'config/auto-connection-check': 'false',
    },
  })

  // Simulate a browser with neither WebGPU nor WebGL, regardless of the CI GPU.
  await page.call('Page.addScriptToEvaluateOnNewDocument', {
    source: `
      window.__earthRejections = []
      addEventListener('unhandledrejection', event => {
        window.__earthRejections.push(String(event.reason))
      })
      Object.defineProperty(navigator, 'gpu', { configurable: true, value: undefined })
      const getContext = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (type, ...args) {
        if (['webgl', 'webgl2', 'experimental-webgl', 'webgpu'].includes(type)) return null
        return getContext.call(this, type, ...args)
      }
    `,
  })
  await page.reload()
  assert.notEqual(
    await waitFor(
      () =>
        page.evaluate(
          "location.hash.includes('proxies') && !!document.querySelector('.overflow-y-scroll')",
        ),
      { timeout: 20000 },
    ),
    null,
  )

  for (let cycle = 0; cycle < 2; cycle++) {
    await page.evaluate("location.hash='#/overview'")
    assert.notEqual(
      await waitFor(
        () => page.evaluate("!!document.body?.innerText.includes('3D rendering is unavailable')"),
        { timeout: 20000 },
      ),
      null,
      'Unsupported GPU fallback must be visible',
    )
    await sleep(300)
    assert.equal(await page.evaluate("document.querySelectorAll('canvas.cursor-grab').length"), 0)
    assert.deepEqual(
      await page.evaluate('window.__earthRejections'),
      [],
      'Failed initialization must not cause an unhandled cleanup rejection',
    )
    await page.evaluate("location.hash='#/proxies'")
    assert.notEqual(
      await waitFor(
        () =>
          page.evaluate(
            "location.hash === '#/proxies' && !document.querySelector('.overview-heading')",
          ),
        { timeout: 10000 },
      ),
      null,
    )
  }
  await page.close()
  console.log('Earth GPU fallback: two mount/unmount cycles without leaked canvas or rejection.')
} finally {
  await harness.close()
}
