import assert from 'node:assert/strict'
import { waitFor } from './lib/cdp.mjs'
import { startHarness } from './lib/harness.mjs'

const h = await startHarness({ groups: 4, nodes: 8, connections: 20 })
// A nested mock selector verifies that the selected chain, not just the root, survives recycling.
h.mock.proxies['Group-000'].all.push('Group-001')
h.mock.proxies['Group-000'].now = 'Group-001'
const settings = {
  'config/language': 'zh-CN',
  'config/appearance-mode': 'light',
  'config/default-theme': 'glacier-dark',
  'config/split-overview-page': 'true',
  'config/auto-ip-check': 'false',
  'config/auto-connection-check': 'false',
  'config/check-upgrade-core': 'false',
  'config/rule-display-style': 'card',
}
const themes = ['light', 'dark', 'glacier-light', 'glacier-dark', 'carbon-light', 'carbon-dark']
const locales = ['zh-CN', 'zh-TW', 'en-US', 'ru-RU']
const fixture = (n) =>
  Array.from({ length: n }, (_, i) => ({
    type: 'DomainSuffix',
    payload: `qa-${n}-${String(i).padStart(3, '0')}.example.test`,
    proxy: 'Group-000',
    size: 1,
  }))
const awaitState = async (p, e) =>
  assert.notEqual(await waitFor(() => p.evaluate(e), { timeout: 15000, interval: 30 }), null, e)
const row = (n, i = 0) => `qa-${n}-${String(i).padStart(3, '0')}.example.test`
const byPayload = (n, i = 0) =>
  `[...document.querySelectorAll('.collapse-title')].find(e=>e.textContent.includes(${JSON.stringify(row(n, i))}))`
const read = (n) => `(()=>{
  const items=[...document.querySelectorAll('.collapse-title')].filter(e=>e.textContent.includes('qa-${n}-'));
  const first=items.find(e=>e.textContent.includes(${JSON.stringify(row(n))}));
  const a=first?.closest('.base-container'), b=items[1]?.closest('.base-container'), r=a?.getBoundingClientRect(), s=b?.getBoundingClientRect();
  return {count:items.length,virtual:!!first?.closest('[data-index]'),first:!!first,rect:r?[r.x,r.y,r.width,r.height]:null,gap:r&&s?s.top-r.bottom:null,
    radius:a?getComputedStyle(a).borderRadius:null,overflow:document.documentElement.scrollWidth>innerWidth,
    last:items.some(e=>e.textContent.includes(${JSON.stringify(row(n, n - 1))}))}
})()`
const noSlide =
  "!document.querySelector('.slide-left-enter-active,.slide-right-enter-active,.slide-left-leave-active,.slide-right-leave-active,.page-enter-active,.page-leave-active')"
const setRules = async (n) => h.setMockControl({ rules: fixture(n), stableLatency: true })
const navigateRules = async (p, n, mobile) => {
  await setRules(n)
  await p.evaluate("location.hash='#/proxies'")
  await awaitState(p, `location.hash==='#/proxies' && ${noSlide}`)
  if (mobile) {
    const coords = await p.evaluate(
      `(()=>{const e=[...document.querySelectorAll('.tab-bar-item')].find(x=>x.textContent.trim()==='规则');const r=e.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`,
    )
    await p.click(...coords)
  } else await p.evaluate("location.hash='#/rules'")
  await awaitState(p, `location.hash==='#/rules' && ${noSlide} && !!(${byPayload(n)})`)
  await p.evaluate('document.fonts.ready.then(()=>true)')
}
const check = async (p, n, virtual) => {
  const a = await p.evaluate(read(n))
  assert.equal(a.virtual, virtual, JSON.stringify({ n, virtual, a }))
  assert(a.first && !a.overflow, JSON.stringify(a))
  if (virtual) assert(a.count < n, JSON.stringify(a))
  else assert.equal(a.count, n, JSON.stringify(a))
  return a
}
const scroll = async (p, n, end) => {
  const first = `[...document.querySelectorAll('.collapse-title')].find(e=>e.textContent.includes('qa-${n}-'))`
  assert(await p.evaluate(`!!(${first})?.closest('[data-index]')`))
  await p.evaluate(`(async()=>{for(let i=0;i<30;i++){
    const row=(${first}).closest('[data-index]');const el=row.closest('.overflow-y-auto');
    el.scrollTop=${end ? 'el.scrollHeight' : '0'};el.dispatchEvent(new Event('scroll'));
    await new Promise(r=>requestAnimationFrame(r));
    if(${end ? `!!(${byPayload(n, n - 1)})` : `!!(${byPayload(n)})`}) break;
  }})()`)
  await awaitState(p, `!!(${byPayload(n, end ? n - 1 : 0)})`)
}
try {
  const p = await h.openProxiesPage({
    viewport: { width: 390, height: 844, mobile: true },
    settings,
  })
  try {
    for (const n of [60, 61, 180]) {
      await navigateRules(p, n, true)
      const a = await check(p, n, n > 60)
      console.log('mobile threshold', n, a)
      if (n === 180) assert.deepEqual([a.rect[0], a.rect[2], a.gap, a.radius], [12, 366, 8, '28px'])
    }
    await scroll(p, 180, true)
    assert.equal(await p.evaluate(read(180)).then((x) => x.first), false)
    await scroll(p, 180, false)
    const filter = async (value) => {
      await p.evaluate(
        `(()=>{const e=document.querySelector('.page-tools input[placeholder*="Regex"]');e.value=${JSON.stringify(value)};e.dispatchEvent(new Event('input',{bubbles:true}))})()`,
      )
    }
    await filter('qa-180-00')
    await awaitState(p, `(${read(180)}).count===10&&!(${read(180)}).virtual`)
    await filter('')
    await awaitState(p, `(${read(180)}).virtual && (${read(180)}).count<180`)
    // The expanded rule must survive virtual-row removal and remounting.
    await p.evaluate(`(${byPayload(180)}).click()`)
    await awaitState(
      p,
      `!!(${byPayload(180)})?.closest('.collapse')?.querySelector('[data-group-name="Group-000"]')`,
    )
    await p.evaluate(
      `[...(${byPayload(180)}).querySelectorAll('.proxy-chain-node')].find(e=>e.textContent.trim()==='Group-001').click()`,
    )
    await awaitState(
      p,
      `!!(${byPayload(180)})?.closest('.collapse')?.querySelector('[data-group-name="Group-001"]')`,
    )
    await scroll(p, 180, true)
    await awaitState(p, `!(${byPayload(180)})`)
    await scroll(p, 180, false)
    await awaitState(
      p,
      `!!(${byPayload(180)})?.closest('.collapse')?.querySelector('[data-group-name="Group-001"]')`,
    )
    await filter('qa-180-001')
    await awaitState(p, `!(${byPayload(180)})&&(${read(180)}).count===1`)
    await filter('')
    await awaitState(
      p,
      `!!(${byPayload(180)})?.closest('.collapse')?.querySelector('[data-group-name="Group-001"]')`,
    )
    await p.evaluate(`(${byPayload(180)}).click()`)
    await awaitState(
      p,
      `!(${byPayload(180)})?.closest('.collapse')?.querySelector('[data-group-name="Group-001"]')`,
    )
    console.log('scroll, search, expanded-rule recycling passed')
    await p.evaluate(
      `(()=>{const f=document.createElement('iframe');f.hidden=true;document.body.append(f);window.ruleStore=f.contentWindow.localStorage})()`,
    )
    for (const theme of themes) {
      for (const lang of locales) {
        await p.evaluate(
          `ruleStore.setItem('config/default-theme','${theme}');ruleStore.setItem('config/language','${lang}')`,
        )
        await awaitState(
          p,
          `document.documentElement.dataset.theme==='${theme}'&&document.documentElement.lang==='${lang}'`,
        )
        await p.evaluate('document.fonts.ready.then(()=>true)')
        const a = await check(p, 180, true)
        assert.equal(
          a.radius,
          theme.startsWith('glacier') ? '28px' : theme.startsWith('carbon') ? '18px' : '12px',
        )
        assert(a.rect[0] >= 0 && a.rect[0] + a.rect[2] <= 390.1, JSON.stringify(a))
        console.log('theme/locale', theme, lang, a.count, a.radius)
      }
    }
    // Restore a supported locale, then verify a real Dock route transition.
    await p.evaluate("ruleStore.setItem('config/language','zh-CN')")
    await awaitState(p, "document.documentElement.lang==='zh-CN'")
    // The provider tab and table presentation must not enter the mobile-card branch.
    await h.setMockControl({
      ruleProviders: {
        'qa-provider': {
          name: 'qa-provider',
          behavior: 'domain',
          format: 'mrs',
          type: 'Rule',
          ruleCount: 180,
          vehicleType: 'HTTP',
          updatedAt: '2026-01-01T00:00:00Z',
        },
      },
    })
    await navigateRules(p, 180, true)
    await awaitState(p, "!!document.querySelector('button[data-value=ruleProvider]')")
    await p.evaluate("document.querySelector('button[data-value=ruleProvider]').click()")
    await awaitState(
      p,
      "document.querySelector('button[data-value=ruleProvider]').getAttribute('aria-selected')==='true'&&!document.querySelector('.collapse-title')&&document.querySelector('.home-page').textContent.includes('qa-provider')",
    )
    await p.evaluate("document.querySelector('button[data-value=rules]').click()")
    await awaitState(p, `(${read(180)}).virtual`)
    await p.evaluate("ruleStore.setItem('config/rule-display-style','table')")
    await awaitState(
      p,
      "!!document.querySelector('tbody')&&document.querySelector('tbody').textContent.includes('qa-180-000')",
    )
    await p.evaluate("ruleStore.setItem('config/rule-display-style','card')")
    await awaitState(p, `(${read(180)}).virtual`)
    console.log('provider tab and table style passed')
    for (const route of ['日志', '设置', '规则']) {
      const coords = await p.evaluate(
        `(()=>{const e=[...document.querySelectorAll('.tab-bar-item')].find(x=>x.textContent.trim()===${JSON.stringify(route)});const r=e.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`,
      )
      await p.click(...coords)
      await awaitState(
        p,
        `!![...document.querySelectorAll('.tab-bar-item')].find(x=>x.textContent.trim()===${JSON.stringify(route)}&&x.getAttribute('aria-current')==='page')&&${noSlide}`,
      )
    }
    await check(p, 180, true)
    console.log('Dock route transitions passed')
  } finally {
    await p.close()
  }
  for (const [width, height, mobile, counts] of [
    [320, 640, true, [61, 180]],
    [844, 390, true, [180, 201]],
    [1440, 900, false, [180, 200, 201]],
  ]) {
    const p = await h.openProxiesPage({ viewport: { width, height, mobile }, settings })
    try {
      if (width === 320) await p.evaluate("document.documentElement.style.fontSize='125%'")
      for (const n of counts) {
        await navigateRules(p, n, width < 768)
        const a = await check(p, n, n > (width < 768 ? 60 : 200))
        console.log('viewport boundary', width, n, a.count, a.virtual)
        if (width === 1440 && n === 201) {
          await p.evaluate(`(${byPayload(n)}).click()`)
          await awaitState(
            p,
            `!!(${byPayload(n)})?.closest('.collapse')?.querySelector('[data-group-name="Group-000"]')`,
          )
          await p.evaluate(
            `[...(${byPayload(n)}).querySelectorAll('.proxy-chain-node')].find(e=>e.textContent.trim()==='Group-001').click()`,
          )
          await awaitState(
            p,
            `!!(${byPayload(n)})?.closest('.collapse')?.querySelector('[data-group-name="Group-001"]')`,
          )
          await scroll(p, n, true)
          await awaitState(p, `!(${byPayload(n)})`)
          await scroll(p, n, false)
          await awaitState(
            p,
            `!!(${byPayload(n)})?.closest('.collapse')?.querySelector('[data-group-name="Group-001"]')`,
          )
          console.log('desktop expanded-rule recycling passed')
        }
      }
    } finally {
      await p.close()
    }
  }
} finally {
  await h.close()
}
