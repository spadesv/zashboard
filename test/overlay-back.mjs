import assert from 'node:assert/strict'
import { waitFor } from './lib/cdp.mjs'
import { startHarness } from './lib/harness.mjs'
import { serveDirectory } from './lib/static-server.mjs'

const app = import.meta.main && process.argv[2] ? await serveDirectory(process.argv[2]) : null
const h = await startHarness({
  groups: 4,
  nodes: 6,
  connections: 2,
  appUrl: process.env.APP_URL || app?.url,
})
const route = '#/settings?section=backendSettings'
const upgrade = '[id$=".upgradeCore"] button.setting-action'
const top = '.modal-open:not([inert])'
const backend = (uuid) => ({
  uuid,
  label: uuid,
  type: 'clash',
  protocol: 'http',
  host: '127.0.0.1',
  port: String(h.mock.port),
  password: '',
  secondaryPath: '',
  allowCoreUpgrade: true,
})
try {
  for (const [width, height, touch] of [
    [390, 844, true],
    [844, 390, true],
    [1440, 900, false],
  ]) {
    const p = await h.openProxiesPage({
      viewport: { width, height, mobile: touch },
      settings: {
        'config/language': 'en-US',
        'config/two-columns': 'true',
        'config/auto-ip-check': 'false',
        'config/auto-connection-check': 'false',
        'config/check-upgrade-core': 'false',
        'setup/api-list': JSON.stringify(['perf', 'b'].map(backend)),
      },
    })
    try {
      const run = p.evaluate
      const until = async (expr) =>
        assert.notEqual(await waitFor(() => run(expr), { timeout: 7000 }), null, expr)
      const click = async (sel) => {
        const s = JSON.stringify(sel)
        await until(
          `!!document.querySelector(${s})?.getClientRects().length && !document.querySelector('.page-enter-active,.page-leave-active,.modal-enter-active,.modal-leave-active')`,
        )
        await until(
          `(()=>{const e=document.querySelector(${s});return e.getBoundingClientRect().left>=0&&!e.closest("[class*=enter-active]")&&!document.getAnimations().some(a=>a.effect?.target?.contains(e)&&a.playState==="running")})()`,
        )
        const xy = await run(
          `(()=>{const e=document.querySelector(${s});e.scrollIntoView({block:'center',behavior:'instant'});const b=e.getBoundingClientRect(),x=b.x+b.width/2,y=b.y+b.height/2;return e.contains(document.elementFromPoint(x,y))?[x,y]:[b.toJSON(),document.elementFromPoint(x,y)?.outerHTML.slice(0,180)]})()`,
        )
        assert.equal(typeof xy[0], 'number', JSON.stringify(xy))
        await p.click(...xy)
      }
      const layers = (n) =>
        until(
          `document.querySelectorAll('.modal-open').length===${n} && !document.querySelector('.modal-enter-active,.modal-leave-active')`,
        )
      await p.call('Emulation.setTouchEmulationEnabled', { enabled: touch })
      await run(`location.hash='${route}'`)
      await until(`!!document.querySelector('${upgrade}')`)
      const historySnapshot = async () => {
        const { currentIndex, entries } = await p.call('Page.getNavigationHistory')
        return { currentIndex, urls: entries.map((entry) => entry.url) }
      }
      await until(
        `history.state?.current === '${route.slice(1)}' && !document.querySelector('[class*=enter-active]')`,
      )
      const initial = await historySnapshot()
      assert.ok(initial.urls[initial.currentIndex].endsWith(route))
      await click(upgrade)
      await layers(1)
      const scroll = `document.querySelector('[data-category-key=backendSettings]').closest('.overflow-y-scroll').scrollTop`
      await run(scroll + '=120')
      const y = await run(scroll)
      if (touch) assert.ok(y > 0)
      await run('history.back()')
      await until(`location.hash!=='${route}' || !document.querySelector('.modal-open')`)
      assert.equal(await run('location.hash'), route)
      await layers(0)
      assert.equal(await run(scroll), y)
      console.log(width, 'Back kept route and scroll', y)
      const escape = async () => {
        for (const type of ['keyDown', 'keyUp'])
          await p.call('Input.dispatchKeyEvent', {
            type,
            key: 'Escape',
            code: 'Escape',
            windowsVirtualKeyCode: 27,
          })
      }
      const back = async () => {
        const { entries, currentIndex } = await p.call('Page.getNavigationHistory')
        await p.call('Page.navigateToHistoryEntry', { entryId: entries[currentIndex - 1].id })
      }
      const nest = async () => {
        await click(upgrade)
        await click(top + ' .dialog-body button:nth-child(2)')
        await layers(2)
        assert.ok(await run("!!document.querySelector('.confirm-actions')"))
      }
      await nest()
      await back()
      await layers(1)
      assert.equal(await run('location.hash'), route)
      await back()
      await layers(0)
      await until(`location.hash==='${route}'`)
      await nest()
      await run('history.back()')
      await until("!!document.querySelector('.modal-leave-active')")
      await run('history.back()')
      await layers(0)
      assert.equal(await run('location.hash'), route)
      assert.equal(h.mock.counters.upgrades, 0)
      for (const exit of ['button', 'backdrop', 'Escape', ...(touch ? ['swipe'] : [])]) {
        await click(upgrade)
        await layers(1)
        if (exit === 'button') await click(top + ' .dialog-heading button')
        if (exit === 'backdrop') await p.click(4, 4)
        if (exit === 'Escape') await escape()
        if (exit === 'swipe') {
          const y = await run(
            "document.querySelector('.dialog-heading').getBoundingClientRect().top+14",
          )
          for (const [type, dy] of [
            ['touchStart', 0],
            ['touchMove', 24],
            ['touchMove', 133],
            ['touchEnd', 0],
          ])
            await p.call('Input.dispatchTouchEvent', {
              type,
              touchPoints: type === 'touchEnd' ? [] : [{ x: 96, y: y + dy }],
            })
        }
        await layers(0)
        assert.equal(await run('location.hash'), route)
      }
      assert.deepEqual(await historySnapshot(), initial)
      console.log(width, 'Nested, rapid back, manual dismissal PASS')
      await run('history.back()')
      await until(
        "location.hash==='#/proxies' && !!document.querySelector('[data-group-name]') && !document.querySelector('[class*=enter-active],[class*=leave-active]')",
      )
      await until("history.state?.current==='/proxies'")
      await run('history.forward()')
      await until(`location.hash==='${route}'`)
      await layers(0)
      await nest()
      await run(
        `(()=>{const f=document.createElement('iframe');document.body.append(f);f.contentWindow.localStorage.setItem('setup/active-uuid','b');f.remove()})()`,
      )
      await layers(0)
      assert.equal(h.mock.counters.upgrades, 0)
      await run('history.back()')
      await until("location.hash==='#/proxies' && !!document.querySelector('[data-group-name]')")
      console.log(width, 'Forward and backend switch PASS')
      if (width === 390) {
        const panel = '.panel-reveal-panel'
        const card = '[data-group-name] > .base-container'
        for (const dismiss of ['back', 'Escape', 'backdrop']) {
          await click(card)
          await until(`!!document.querySelector('${panel}:not(.invisible,.panel-reveal-moving)')`)
          if (dismiss === 'back') await run('history.back()')
          if (dismiss === 'Escape') await escape()
          if (dismiss === 'backdrop') await p.click(4, 4)
          await until(`!document.querySelector('${panel}')`)
          assert.equal(await run('location.hash'), '#/proxies')
        }
        console.log('PanelReveal PASS')
        await until('!history.state.zashboardOverlay')
        // A reload loses the in-memory stack, including on older browsers.
        await run(`location.hash='${route}'`)
        await until(`!!document.querySelector('${upgrade}')`)
        await p.call('Page.addScriptToEvaluateOnNewDocument', {
          source: "Object.defineProperty(window,'navigation',{value:undefined})",
        })
        await p.reload()
        await until(`location.hash==='${route}' && !!document.querySelector('${upgrade}')`)
        await nest()
        await run('history.back()')
        await layers(1)
        await run('history.back()')
        await layers(0)
        assert.equal(await run('location.hash'), route)
        await click(upgrade)
        await layers(1)
        const before = await run('performance.timeOrigin')
        await p.reload()
        await until(
          `performance.timeOrigin!==${before} && location.hash==='${route}' && !!document.querySelector('${upgrade}') && !history.state.zashboardOverlay`,
        )
        await layers(0)
        await click(upgrade)
        await layers(1)
        await escape()
        await layers(0)
        await until('!history.state.zashboardOverlay')
        console.log('Deep link, fallback and reload PASS')
      }
    } finally {
      await p.close()
    }
  }
} finally {
  await h.close()
  app?.close()
}
