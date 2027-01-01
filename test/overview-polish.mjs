import assert from 'node:assert/strict'
import { sleep, waitFor } from './lib/cdp.mjs'
import { startHarness } from './lib/harness.mjs'
import { createMockServer } from './mock-server.mjs'
const h = await startHarness({ groups: 3, nodes: 4, connections: 2 })
const delayed = await createMockServer({ groups: 2, nodes: 3, connections: 2 })

const themes = ['light', 'dark', 'carbon-light', 'carbon-dark', 'glacier-light', 'glacier-dark']
const baseSettings = {
  'config/language': 'zh-CN',
  'config/split-overview-page': 'true',
  'config/is-sidebar-collapsed': 'false',
  'config/appearance-mode': 'light',
  'config/default-theme': 'carbon-dark',
  'config/auto-ip-check': 'false',
  'config/auto-connection-check': 'false',
  'config/check-upgrade-core': 'false',
  'config/overview-card-order': JSON.stringify(
    [
      'ChartsCard',
      'NetworkCard',
      'EarthGlobeCard',
      'TopologyCharts',
      'ProviderTrafficOverview',
      'ConnectionHistory',
      'RuleHitCountCard',
    ].map((card) => ({ card, visible: card === 'ChartsCard' })),
  ),
}
const until = async (p, expr, timeout = 10000) =>
  assert.notEqual(await waitFor(() => p.evaluate(expr), { timeout, interval: 50 }), null, expr)
const cross = async (p, entries) =>
  p.evaluate(
    `(()=>{const frame=document.createElement('iframe');frame.hidden=true;document.body.append(frame);for(const [k,v] of Object.entries(${JSON.stringify(entries)})){frame.contentWindow.localStorage.setItem(k,v)}frame.remove()})()`,
  )
const mockControl = (control) =>
  fetch(delayed.url + '/__mock/control', { method: 'POST', body: JSON.stringify(control) }).then(
    (r) => r.json(),
  )
const badgeExpr = `(()=>{const el=document.querySelector('.overview-heading-version'),name=document.querySelector('.overview-heading-name'),control=document.querySelector('.appearance-mode-control');if(!name||!control)return null;const c=control.getBoundingClientRect();return {present:!!el,text:el?.textContent.trim(),modeX:c.x,modeRight:c.right,name:name.textContent.trim(),icon:!!el?.querySelector('svg')}})()`
const move = async (p, x, y) => p.call('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y })
const marker = "document.querySelector('.appearance-mode-control [data-mode=dark]')"
const inspectMode = `(()=>{const e=${marker},s=getComputedStyle(e),g=e.closest('.appearance-mode-control'),b=e.getBoundingClientRect();return {x:b.x+b.width/2,y:b.y+b.height/2,hover:e.matches(':hover'),cursor:s.cursor,color:s.color,bg:s.backgroundColor,shadow:s.boxShadow,outline:s.outlineColor,thumb:getComputedStyle(g,'::before').transform,selected:g.querySelector('[aria-checked=true]').dataset.mode}})()`

try {
  for (const [w, ht, mobile] of [
    [390, 844, true],
    [1440, 900, false],
    [320, 640, true],
  ]) {
    const p = await h.openProxiesPage({
      viewport: { width: w, height: ht, mobile },
      settings: {
        ...baseSettings,
        'setup/api-list': JSON.stringify([
          {
            uuid: 'perf',
            type: 'clash',
            protocol: 'http',
            host: '127.0.0.1',
            port: String(h.mock.port),
            password: '',
            secondaryPath: '',
            label: 'NanoPi M5',
          },
          {
            uuid: 'slow',
            type: 'clash',
            protocol: 'http',
            host: '127.0.0.1',
            port: String(delayed.port),
            password: '',
            secondaryPath: '',
            label: 'Backup router',
          },
        ]),
      },
    })
    try {
      if (w === 320) await p.evaluate("document.documentElement.style.fontSize='125%'")
      await p.evaluate("location.hash='#/overview'")
      await until(
        p,
        "document.querySelector('.overview-heading-version')?.textContent.trim()==='v1.19.0'",
      )
      await until(
        p,
        `(()=>{const b=document.querySelector('.appearance-mode-control')?.getBoundingClientRect();return b&&Math.abs(b.right-(innerWidth-24))<1&&!document.querySelector('[data-outgoing-bar],.page-enter-active,.page-leave-active')})()`,
      )
      const before = await p.evaluate(badgeExpr)
      await mockControl({
        versionDelayMs: 2500,
        versionStatus: 200,
        versionInfo: { version: 'v1.19.36', meta: true },
      })
      let requests = delayed.counters.versions
      await cross(p, { 'setup/active-uuid': 'slow' })
      await until(
        p,
        "document.querySelector('.overview-heading-name')?.textContent.includes('Backup')",
      )
      await until(p, "!document.querySelector('.overview-heading-version')")
      assert.notEqual(
        await waitFor(() => delayed.counters.versions > requests, { timeout: 4000, interval: 20 }),
        null,
      )
      // Hide an empty version label without moving the mode control.
      const pending = await p.evaluate(badgeExpr)
      assert.equal(pending.present, false)
      assert(Math.abs(pending.modeX - before.modeX) < 1)
      if (process.env.POLISH_SCREENSHOTS)
        await p.screenshot(`${process.env.POLISH_SCREENSHOTS}/pending-${w}.png`)
      // Simulate the user dismissing the transient connection toast on mobile.
      if (mobile) {
        const close = await p.evaluate(
          `(()=>{const e=document.querySelector('[class*="z-[100001]"] button');if(!e)return null;const r=e.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`,
        )
        if (close) await p.click(...close)
        await sleep(250)
        assert.equal(
          await p.evaluate("!!document.querySelector('.overview-heading-version')"),
          false,
        )
      }
      await until(
        p,
        "document.querySelector('.overview-heading-version')?.textContent.trim()==='v1.19.36'",
      )
      const after = await p.evaluate(badgeExpr)
      await mockControl({ versionDelayMs: 1200, versionStatus: 500 })
      await cross(p, { 'setup/active-uuid': 'perf' })
      await until(
        p,
        "document.querySelector('.overview-heading-version')?.textContent.trim()==='v1.19.0'",
      )
      requests = delayed.counters.versions
      await cross(p, { 'setup/active-uuid': 'slow' })
      await until(p, "!document.querySelector('.overview-heading-version')")
      assert.notEqual(
        await waitFor(() => delayed.counters.versions > requests, { timeout: 4000, interval: 20 }),
        null,
      )
      await until(p, `!document.querySelector('[class*="z-[100001]"]')`, 6000)
      const failed = await p.evaluate(badgeExpr)
      assert.equal(failed.present, false)
      // A delayed response from a former backend must never replace the active version.
      await cross(p, { 'setup/active-uuid': 'perf' })
      await until(
        p,
        "document.querySelector('.overview-heading-version')?.textContent.trim()==='v1.19.0'",
      )
      await mockControl({
        versionDelayMs: 1500,
        versionStatus: 200,
        versionInfo: { version: 'v9.9.9', meta: true },
      })
      requests = delayed.counters.versions
      await cross(p, { 'setup/active-uuid': 'slow' })
      assert.notEqual(
        await waitFor(() => delayed.counters.versions > requests, { timeout: 4000, interval: 20 }),
        null,
      )
      await cross(p, { 'setup/active-uuid': 'perf' })
      await until(
        p,
        "document.querySelector('.overview-heading-version')?.textContent.trim()==='v1.19.0'",
      )
      let stale = false
      for (let t = performance.now(); performance.now() - t < 1800;) {
        let v = await p.evaluate(badgeExpr)
        if (v?.text === 'v9.9.9') stale = true
        await sleep(45)
      }
      assert(!stale)
      assert(after.icon)
      console.log(w, 'pending, failure, recovery and stale version checks PASS')
    } finally {
      await p.close()
    }
  }
  const p = await h.openProxiesPage({
    viewport: { width: 1440, height: 900, mobile: false },
    settings: baseSettings,
  })
  try {
    await p.evaluate("location.hash='#/overview'")
    await until(
      p,
      "document.querySelector('.appearance-mode-control [data-mode=dark]') && !document.querySelector('[data-outgoing-bar],.page-enter-active,.page-leave-active')",
    )
    // Headless Shell reports no primary pointer, even when CDP sends real mouse events.
    // Exercise the exact production media rule in the rendered UI by simulating its
    // active state only in that environment. Keep the original condition for touch.
    const simulatedHover = await p.evaluate(`(() => {
      if (matchMedia('(hover: hover) and (pointer: fine)').matches) return false
      if (!matchMedia('(pointer: none)').matches) throw Error('Unexpected desktop pointer')
      const find = rules => {
        for (const rule of rules) {
          if (rule instanceof CSSMediaRule && rule.conditionText.includes('pointer: fine') &&
              [...rule.cssRules].some(r => r.selectorText?.includes('appearance-mode-control'))) return rule
          if (rule.cssRules) { const nested = find(rule.cssRules); if (nested) return nested }
        }
      }
      for (const sheet of document.styleSheets) {
        const rule=find(sheet.cssRules)
        if (rule) {
          window.polishHoverRule=rule
          window.polishHoverCondition=rule.media.mediaText
          rule.media.mediaText='all'
          return true
        }
      }
      throw Error('Missing production hover media rule')
    })()`)
    if (simulatedHover)
      console.log('Headless pointer:none; simulated active desktop hover media rule')
    for (const theme of themes) {
      await cross(p, { 'config/default-theme': theme, 'config/appearance-mode': 'light' })
      await until(p, 'document.documentElement.dataset.theme===' + JSON.stringify(theme))
      await move(p, 500, 600)
      await until(p, '!' + marker + ".matches(':hover')")
      const before = await p.evaluate(inspectMode)
      await move(p, before.x, before.y)
      await until(p, marker + ".matches(':hover')")
      const over = await p.evaluate(inspectMode)
      assert.notEqual(over.color, before.color)
      assert.notEqual(over.bg, before.bg)
      assert.equal(over.selected, before.selected)
      assert.equal(over.thumb, before.thumb)
      if (process.env.POLISH_SCREENSHOTS)
        await p.screenshot(`${process.env.POLISH_SCREENSHOTS}/hover-${theme}.png`)
      console.log(theme, 'neutral unselected hover PASS')
    }
    if (simulatedHover)
      await p.evaluate('window.polishHoverRule.media.mediaText=window.polishHoverCondition')
    await p.call('Emulation.setTouchEmulationEnabled', { enabled: true })
    await until(p, "matchMedia('(pointer: coarse)').matches")
    const touch = await p.evaluate(inspectMode)
    // No desktop hover feedback on a touch-capable primary pointer.
    assert.equal(touch.bg, 'rgba(0, 0, 0, 0)')
    await p.call('Emulation.setTouchEmulationEnabled', { enabled: false })
    await p.evaluate("location.hash='#/settings'")
    await until(
      p,
      "!document.querySelector('[data-outgoing-bar],.page-enter-active,.page-leave-active') && [...document.querySelectorAll('button.btn')].some(e=>e.textContent.trim()==='自定义')",
    )
    const button =
      "[...document.querySelectorAll('button.btn')].find(e=>e.textContent.trim()==='自定义')"
    const pos = await p.evaluate(
      '(()=>{const r=(' +
        button +
        ').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()',
    )
    await move(p, ...pos)
    await until(p, '(' + button + ").matches(':hover') && !(" + button + ').getAnimations().length')
    const ratio = await p.evaluate(
      `(()=>{const s=getComputedStyle(${button}),canvas=document.createElement('canvas');canvas.width=canvas.height=1;const c=canvas.getContext('2d',{willReadFrequently:true});const L=color=>{c.clearRect(0,0,1,1);c.fillStyle=color;c.fillRect(0,0,1,1);const [r,g,b,a]=c.getImageData(0,0,1,1).data;if(a!==255)throw Error('Expected opaque color');const v=[r,g,b].map(n=>{n/=255;return n<=.04045?n/12.92:((n+.055)/1.055)**2.4});return .2126*v[0]+.7152*v[1]+.0722*v[2]};const a=L(s.color),b=L(s.backgroundColor);return (Math.max(a,b)+.05)/(Math.min(a,b)+.05)})()`,
    )
    assert(ratio >= 4.5, 'Glacier Dark contrast ' + ratio)
    if (process.env.POLISH_SCREENSHOTS)
      await p.screenshot(`${process.env.POLISH_SCREENSHOTS}/contrast.png`)
    console.log('Glacier Dark text contrast', ratio)
  } finally {
    await p.close()
  }
} finally {
  await delayed.close()
  await h.close()
}
