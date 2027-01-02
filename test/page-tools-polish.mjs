import assert from 'node:assert/strict'
import { waitFor } from './lib/cdp.mjs'
import { startHarness } from './lib/harness.mjs'

const h = await startHarness({ groups: 24, nodes: 4, connections: 8, appUrl: process.env.APP_URL })
const themes = ['light', 'dark', 'glacier-light', 'glacier-dark', 'carbon-light', 'carbon-dark']
const locales = ['zh-CN', 'zh-TW', 'en-US', 'ru-RU']
const routes = ['proxies', 'connections', 'rules', 'logs']
// The mock returns an empty rules list unless explicitly seeded. Non-virtual
// RulesPage renders no card for an empty list, so it cannot prove alignment.
const rules = Array.from({ length: 12 }, (_, i) => ({
  type: 'DomainSuffix',
  payload: `alignment-${i}.example.test`,
  proxy: 'Group-000',
  size: 1,
}))
const settings = {
  'config/default-theme': 'light',
  'config/appearance-mode': 'light',
  'config/split-overview-page': 'true',
  'config/is-sidebar-collapsed': 'false',
  'config/proxy-folder-mode-setting': 'on',
  'config/rule-display-style': 'card',
  'config/auto-connection-check': 'false',
  'config/auto-ip-check': 'false',
  'config/check-upgrade-core': 'false',
}
const until = async (p, expr, context = '') => {
  const result = await waitFor(() => p.evaluate(expr), { timeout: 12000 })
  if (result === null) {
    const state = await p.evaluate(`(()=>({
      hash:location.hash,
      toolbars:[...document.querySelectorAll('.page-tools')].map(e=>({
        classes:e.className,
        siblings:[...e.parentElement.children].map(c=>c.className),
      })),
      cards:document.querySelectorAll('.base-container,.collapse-motion').length,
      rules:document.querySelector('.page-card-content')?.textContent?.slice(0,180),
    }))()`)
    assert.fail(`${context}: ${expr} — ${JSON.stringify(state)}`)
  }
}
const cross = (p, values) =>
  p.evaluate(
    `(()=>{const f=document.createElement('iframe');f.hidden=true;document.body.append(f);for(const [k,v] of Object.entries(${JSON.stringify(values)}))f.contentWindow.localStorage.setItem(k,v);f.remove()})()`,
  )
const cardSelector = [
  ':scope > .base-container',
  ':scope > .page-card-virtual-wrap > .page-card-virtual > [data-index] > .base-container',
  ':scope > .page-card-content > div > .base-container',
  ':scope > .proxy-page-columns [data-proxy-page-item] > .collapse-motion-placeholder > .collapse-motion',
  ':scope > .proxy-page-columns [data-proxy-page-item] > [data-group-name] > .base-container',
].join(',')
const read = `(()=>{
  const bar=document.querySelector('.page-tools'),b=bar.getBoundingClientRect(),row=bar.firstElementChild,
    style=getComputedStyle(bar),f=document.querySelector('.mobile-folder-topbar'),r=f?.getBoundingClientRect(),
    sidebar=document.querySelector('#desktop-sidebar [data-nav-key]')?.getBoundingClientRect(),
    controls=[...bar.querySelectorAll('button,input,select')].filter(e=>e.getClientRects().length)
  const cards=[...bar.parentElement.querySelectorAll(${JSON.stringify(cardSelector)})].filter(e=>e.getClientRects().length)
  const cardBounds=cards.map(e=>e.getBoundingClientRect())
  const edges=cards.length?{
    left:Math.min(...cardBounds.map(r=>r.left)),
    right:Math.max(...cardBounds.map(r=>r.right)),
    inset:cards.every(e=>getComputedStyle(e).boxShadow.includes('inset')),
  }:null
  return {x:b.x,y:b.y,h:b.height,right:b.right,radius:parseFloat(style.borderTopLeftRadius),edges,
    oneRow:row.matches('.flex:not(.flex-col,.flex-wrap)'),
    sidebar:sidebar?sidebar.y+sidebar.height/2:null,
    fits:controls.every(e=>{const r=e.getBoundingClientRect();return r.left>=b.left-1&&r.right<=b.right+1}),
    overflow:document.documentElement.scrollWidth>innerWidth,
    folder:f?{x:r.x,y:r.y,right:r.right,bottom:r.bottom,radius:parseFloat(getComputedStyle(f).borderTopLeftRadius),gear:f.lastElementChild.getBoundingClientRect().width}:null,
    bottom:b.bottom}
})()`
try {
  await h.setMockControl({ rules, stableLatency: true })
  for (const [width, height, mobile, scale] of [
    [1440, 900, false, 1],
    [390, 844, true, 1],
    [320, 640, true, 1.25],
    [844, 390, true, 1],
  ]) {
    const p = await h.openProxiesPage({ viewport: { width, height, mobile }, settings })
    try {
      await p.call('Emulation.setTouchEmulationEnabled', {
        enabled: mobile,
        ...(mobile ? { maxTouchPoints: 5 } : {}),
      })
      await p.evaluate(`document.documentElement.style.fontSize='${scale * 100}%'`)
      for (const theme of themes) {
        const floating = theme.startsWith('glacier') || theme.startsWith('carbon')
        const carbon = theme.startsWith('carbon')
        for (const locale of locales) {
          await cross(p, {
            'config/default-theme': theme,
            'config/dark-theme': theme,
            'config/language': locale,
          })
          await until(p, `document.documentElement.dataset.theme===${JSON.stringify(theme)}`)
          for (const route of routes) {
            const scenario = `${width}x${height} ${theme} ${locale} ${route}`
            await p.evaluate(`location.hash='#/${route}'`)
            await until(
              p,
              `location.hash==='#/${route}'&&document.querySelectorAll('.page-tools').length===1&&!document.querySelector('.page-enter-active,.page-leave-active,.slide-left-enter-active,.slide-left-leave-active,.slide-right-enter-active,.slide-right-leave-active,[data-outgoing-bar]')`,
              scenario,
            )
            await p.evaluate(
              'document.fonts.ready.then(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))',
            )
            if (route === 'rules')
              await until(
                p,
                "document.querySelector('.page-card-content')?.textContent.includes('alignment-0.example.test')",
                scenario,
              )
            if (floating)
              await until(
                p,
                `!!document.querySelector('.page-tools').parentElement.querySelector(${JSON.stringify(cardSelector)})`,
                scenario,
              )
            const b = await p.evaluate(read)
            const label = `${scenario}: ${JSON.stringify(b)}`
            assert(!b.overflow && b.fits, label)
            assert.equal(b.radius, floating ? (carbon ? 22 : b.oneRow ? 999 : 28) : 0, label)
            if (floating) {
              assert(b.edges?.inset, label)
              assert(
                Math.abs(b.edges.left - b.x) < 1 && Math.abs(b.edges.right - b.right) < 1,
                label,
              )
            }
            if (floating && !mobile) {
              assert.equal(b.y, 12, label)
              assert.equal(b.h, 62, label)
              assert(Math.abs(b.y + b.h / 2 - b.sidebar) < 1, label)
            }
            if (floating && route === 'proxies') {
              assert(b.folder, label)
              assert.equal(b.folder.radius, carbon ? 12 * scale : 20 * scale, label)
              assert(
                Math.abs(b.folder.x - b.x) < 1 && Math.abs(b.folder.right - b.right) < 1,
                label,
              )
              // A real scroll must keep the separate folder shell below the header.
              await p.evaluate(
                "document.querySelector('.proxy-page-columns').parentElement.scrollTop=200",
              )
              await until(
                p,
                "document.querySelector('.proxy-page-columns').parentElement.scrollTop>0",
                scenario,
              )
              await until(
                p,
                "Math.abs(document.querySelector('.mobile-folder-topbar').getBoundingClientRect().top-document.querySelector('.page-tools').getBoundingClientRect().bottom-8)<1",
                scenario,
              )
              const stuck = await p.evaluate(read)
              assert.equal(stuck.folder.radius, b.folder.radius, label)
              assert(Math.abs(stuck.folder.x - b.folder.x) < 1, label)
              await p.evaluate(
                "document.querySelector('.proxy-page-columns').parentElement.scrollTop=0",
              )
            }
          }
        }
      }
      console.log(`page tools ${width}x${height}, ${scale * 100}% PASS`)
    } finally {
      await p.close()
    }
  }
} finally {
  await h.close()
}
