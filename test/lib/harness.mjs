/*
 * 把「mock 后端 + 静态服务(dist) + headless Chrome + 打开代理页」串成一件事。
 * bench 与 verify 都从这里起步,免得各写一份启动流程。
 */
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { createMockServer } from '../mock-server.mjs'
import { connectBrowser, waitFor } from './cdp.mjs'
import { launchChrome } from './chrome.mjs'
import { findFreePort } from './ports.mjs'
import { serveDirectory } from './static-server.mjs'

const REPO_ROOT = join(import.meta.dirname, '..', '..')

export const DIST_DIR = join(REPO_ROOT, 'dist')

export const startHarness = async ({
  groups = 150,
  nodes = 60,
  connections = 300,
  appUrl,
  headless = true,
} = {}) => {
  if (!appUrl && !existsSync(join(DIST_DIR, 'index.html'))) {
    throw new Error('dist/ 里没有构建产物,先跑 pnpm build(或用 --url 指到已经跑着的服务)')
  }

  const mock = await createMockServer({ groups, nodes, connections })
  const app = appUrl ? { url: appUrl, close: () => {} } : await serveDirectory(DIST_DIR)
  const debuggingPort = await findFreePort()
  const chrome = await launchChrome({ port: debuggingPort, headless })
  const browser = await connectBrowser(debuggingPort)

  const openProxiesPage = async ({ cpuThrottling = 1, viewport = {}, settings = {} } = {}) => {
    const page = await browser.newPage({ cpuThrottling, ...viewport })
    const entries = {
      'setup/api-list': JSON.stringify([
        {
          uuid: 'perf',
          type: 'clash',
          protocol: 'http',
          host: '127.0.0.1',
          port: String(mock.port),
          password: '',
          secondaryPath: '',
          label: 'perf',
        },
      ]),
      'setup/active-uuid': 'perf',
      ...settings,
    }
    const proxiesPage = withProxiesHelpers(page)
    const origin = new URL(app.url).origin
    const waitForProxies = async (reloaded = false) => {
      const ready = await waitFor(
        async () => {
          try {
            return await page.evaluate(
              `location.origin === ${JSON.stringify(origin)} &&
               localStorage.getItem('setup/active-uuid') === 'perf' &&
               document.readyState === 'complete' &&
               Boolean(document.querySelector('.overflow-y-scroll')) &&
               location.hash.includes('proxies')${reloaded ? " && performance.getEntriesByType('navigation')[0]?.type === 'reload'" : ''}`,
            )
          } catch (error) {
            if (error.message.includes('Inspected target navigated or closed')) return false
            throw error
          }
        },
        { timeout: 30000, interval: 200 },
      )
      if (ready === null) {
        const href = await page.evaluate('location.href')
        const text = await page.evaluate('document.body.innerText.slice(0, 200)')
        const active = await page.evaluate("localStorage.getItem('setup/active-uuid')")
        throw new Error(
          `代理页没能打开(${href}, active=${active}, reload=${reloaded})\n页面上是:${text.replace(/\n/g, ' | ')}`,
        )
      }
    }
    try {
      // Seed before the first application module runs. Writing into an already
      // mounted app can race its setup redirect and the subsequent reload.
      const { identifier } = await page.call('Page.addScriptToEvaluateOnNewDocument', {
        source: `if (location.origin === ${JSON.stringify(origin)}) {
          for (const [key, value] of Object.entries(${JSON.stringify(entries)}))
            localStorage.setItem(key, value)
        }`,
      })
      try {
        await page.goto(`${app.url}/#/proxies`)
        await waitForProxies()
      } finally {
        // Later reloads/backend switches must use the app's own stored state.
        await page.call('Page.removeScriptToEvaluateOnNewDocument', { identifier })
      }
      // Preserve the harness's existing reload contract (measurements and
      // benchmarks expect a real reload). Start it only after bootstrap settles.
      proxiesPage.navigationStartedAt = Date.now()
      await page.reload()
      await waitForProxies(true)
      return proxiesPage
    } catch (error) {
      await page.close()
      throw error
    }
  }

  return {
    mock,
    app,
    openProxiesPage,
    setMockControl: (control) =>
      fetch(`${mock.url}/__mock/control`, {
        method: 'POST',
        body: JSON.stringify(control),
      }).then((res) => res.json()),
    async close() {
      browser.close()
      await chrome.close()
      await app.close()
      await mock.close()
    },
  }
}

// 代理页上反复要问的那几个问题,集中在这里
const withProxiesHelpers = (page) => {
  const helpers = {
    groupCardCount: () => page.evaluate(`document.querySelectorAll('[data-group-name]').length`),
    domNodeCount: () => page.evaluate(`document.getElementsByTagName('*').length`),
    scrollMetrics: () =>
      page.evaluateJson(`(() => {
        const el = document.querySelector('.overflow-y-scroll')
        return JSON.stringify(el ? { top: el.scrollTop, height: el.scrollHeight, client: el.clientHeight } : {})
      })()`),
    scrollTo: (top) =>
      page.evaluate(`(() => {
        const el = document.querySelector('.overflow-y-scroll')
        el.scrollTop = ${top}
        el.dispatchEvent(new Event('scroll'))
      })()`),
    // 返回元素中心点坐标,拿来发鼠标事件
    boxOf: (selector, { dx, dy } = {}) =>
      page.evaluateJson(`(() => {
        const el = document.querySelector(${JSON.stringify(selector)})
        if (!el) return 'null'
        const r = el.getBoundingClientRect()
        return JSON.stringify({
          x: Math.round(r.x + (${dx ?? 'null'} ?? r.width / 2)),
          y: Math.round(r.y + (${dy ?? 'null'} ?? r.height / 2)),
        })
      })()`),
    async clickSelector(selector, offset) {
      const box = await helpers.boxOf(selector, offset)

      if (!box) throw new Error(`点不到:${selector}`)

      await page.click(box.x, box.y)

      return box
    },
    waitForCards: (min = 1, timeout = 60000) =>
      waitFor(async () => (await helpers.groupCardCount()) >= min, { timeout }),
  }

  return Object.assign(page, helpers)
}
