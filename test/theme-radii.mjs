import assert from 'node:assert/strict'
import { sleep, waitFor } from './lib/cdp.mjs'
import { startHarness } from './lib/harness.mjs'

const harness = await startHarness({ groups: 2, nodes: 3, connections: 2 })
const themes = ['light', 'dark', 'glacier-light', 'glacier-dark', 'carbon-light', 'carbon-dark']
const languages = ['zh-CN', 'zh-TW', 'en-US', 'ru-RU']
const shownCards = ['ChartsCard', 'NetworkCard', 'EarthGlobeCard', 'TopologyCharts']
const settings = {
  'config/split-overview-page': 'true',
  'config/appearance-mode': 'light',
  'config/default-theme': 'light',
  'config/is-sidebar-collapsed': 'false',
  'config/auto-ip-check': 'false',
  'config/auto-connection-check': 'false',
  'config/check-upgrade-core': 'false',
  'config/earth-projection': '2d',
  'config/overview-card-order': JSON.stringify(
    [...shownCards, 'ProviderTrafficOverview', 'ConnectionHistory', 'RuleHitCountCard'].map(
      (card) => ({ card, visible: shownCards.includes(card) }),
    ),
  ),
}
const overviewSelector = '.earth-globe-card .inner-card'
const readOverview = `(() => {
  const r = e => getComputedStyle(e).borderTopLeftRadius
  const b = e => e.getBoundingClientRect()
  const globe = document.querySelector('.earth-globe-card')
  const ipRow = globe.querySelector('.absolute.top-2')
  const source = ipRow.querySelector('button[role=combobox]')
  const ip = ipRow.querySelector(':scope > div')
  const stats = document.querySelector('.sidebar .bg-base-150.grid')
  const chart = document.querySelector('.charts-card')
  const inner = [...document.querySelectorAll('.inner-card')].filter(e => e.getClientRects().length)
  const parents = [...new Set(inner.map(e => e.closest('.base-container')))].filter(Boolean)
  return {
    outer: parents.map(r), inner: inner.map(r),
    source: r(source), ip: r(ip),
    sameHeight: b(source).height === b(ip).height,
    contained: [source,ip].every(e => b(e).left >= b(ipRow).left - .25 && b(e).right <= b(ipRow).right+.25),
    ipContentsFit: ip.scrollWidth<=ip.clientWidth+1 && ip.querySelector('.font-mono').scrollWidth<=ip.querySelector('.font-mono').clientWidth+1,
    chartExcess: [...chart.querySelectorAll('.inner-card')].map(e=>Math.max(0,e.scrollWidth-e.clientWidth)),
    overflow: document.documentElement.scrollWidth > innerWidth,
    stats: stats ? [r(stats.closest('.base-container')),r(stats)] : null,
  }
})()`
const readSettings = `(() => {
  const r = e => getComputedStyle(e).borderTopLeftRadius
  const visible = s => [...document.querySelectorAll(s)].filter(e=>e.getClientRects().length)
  const grid = visible('.settings-grid')
  const buttons = visible('.setting-action.btn:not(.btn-circle)')
  const selects = visible('.setting-item .custom-select.select-sm:not(.join-item)')
  const toggles = visible('.setting-item .toggle')
  return {grid:grid.map(r),buttons:buttons.map(r),selects:selects.map(r),toggles:toggles.map(r),
    overflow:document.documentElement.scrollWidth>innerWidth}
})()`
const baseRadii = (theme) => {
  if (theme.startsWith('glacier'))
    return {
      outer: 28,
      inner: 20,
      ip: 999,
      action: 999,
      select: 999,
      switch: 999,
      stats: 20,
      menu: 20,
      option: 12,
    }
  if (theme.startsWith('carbon'))
    return {
      outer: 18,
      inner: 14,
      ip: 11,
      action: 10,
      select: 11,
      switch: 8,
      stats: 14,
      menu: 14,
      option: 9,
    }
  return {
    outer: 12,
    inner: 12,
    ip: 8,
    action: 10,
    select: 10,
    switch: 12,
    stats: 10,
    menu: 8,
    option: 6,
  }
}
try {
  for (const [width, height, mobile, scale] of [
    [320, 640, true, 1.25],
    [390, 844, true, 1],
    [844, 390, true, 1],
    [1440, 900, false, 1],
  ]) {
    const page = await harness.openProxiesPage({ viewport: { width, height, mobile }, settings })
    const run = page.evaluate
    const until = async (expr) =>
      assert.notEqual(await waitFor(() => run(expr), { timeout: 15000 }), null, expr)
    try {
      // Provide a reserved sample IP to check actual rendering and privacy masking without using an external IP service.
      await run(`(() => {
        const realFetch=window.fetch;
        window.fetch=(input,options)=>{
          const url=typeof input==='string'?input:input.url;
          if (String(url).startsWith('https://api.myip.la/')) return Promise.resolve(new Response(JSON.stringify({ip:'203.0.113.42',location:{country:'Test',latitude:45,longitude:126}}),{headers:{'content-type':'application/json'}}));
          if (String(url)==='https://www.i5p.com/api/myip') return Promise.resolve(new Response(JSON.stringify({code:0,data:{ip:'2001:db8:abcd:ef01:2345:6789:abcd:ef01',country:'Test',lat:45,lon:126}}),{headers:{'content-type':'application/json'}}));
          return realFetch(input,options);
        };
        document.documentElement.style.fontSize='${scale * 100}%';
        const frame=document.createElement('iframe'); frame.hidden=true;document.body.append(frame);window.radiusStore=frame.contentWindow.localStorage;
        location.hash='#/overview';
      })()`)
      await until(
        `!!document.querySelector('${overviewSelector}') && document.querySelector('.earth-globe-card .absolute.top-2 .font-mono')?.textContent==='203.0.*.*'`,
      )
      await run('document.fonts.ready.then(()=>true)')
      // The explicit theme switch uses stored app settings, not test-only CSS.
      const px = (n, fixed = false) => `${n === 999 || fixed ? n : n * scale}px`
      for (const theme of themes) {
        for (const lang of languages) {
          await run(
            `radiusStore.setItem('config/default-theme','${theme}');radiusStore.setItem('config/language','${lang}')`,
          )
          await until(
            `document.documentElement.dataset.theme==='${theme}' && document.documentElement.lang==='${lang}' && document.querySelector('.earth-globe-card .absolute.top-2 .font-mono')?.textContent==='203.0.*.*'`,
          )
          const e = baseRadii(theme)
          const a = await run(readOverview)
          const label = `${width}/${scale} ${theme} ${lang}`
          assert(a.outer.length >= 4 && a.inner.length >= 7, label)
          assert(
            a.outer.every((r) => r === px(e.outer)),
            JSON.stringify({ label, a }),
          )
          assert(
            a.inner.every((r) => r === px(e.inner)),
            JSON.stringify({ label, a }),
          )
          assert.deepEqual([a.source, a.ip], [px(e.ip), px(e.ip)], label)
          assert(
            a.sameHeight && a.contained && a.ipContentsFit && !a.overflow,
            JSON.stringify({ label, a }),
          )
          if (!mobile)
            assert.deepEqual(
              a.stats,
              [
                px(e.outer),
                px(e.stats, !theme.startsWith('glacier') && !theme.startsWith('carbon')),
              ],
              label,
            )
          // The 3972b55 baseline at 320px / 125% already has 17px and 5px
          // of inner chart overflow in Russian. Do not regress that existing
          // layout edge; all other combinations must fit within one pixel.
          const chartLimit =
            width === 320 && scale === 1.25 && lang === 'ru-RU' ? [17, 5, 0] : [1, 1, 1]
          assert(
            a.chartExcess.every((value, index) => value <= chartLimit[index]),
            JSON.stringify({ label, a }),
          )
          // Switching privacy state must remain functional even when the source/label wrap on narrow screens.
          if (lang === 'ru-RU') {
            await run(
              "document.querySelector('.earth-globe-card .absolute.top-2 > div button').click()",
            )
            await until(
              "document.querySelector('.earth-globe-card .absolute.top-2 .font-mono')?.textContent==='203.0.113.42'",
            )
            const full = await run(readOverview)
            assert(
              full.contained && full.ipContentsFit && !full.overflow,
              JSON.stringify({ label, full }),
            )
            await run(
              "document.querySelector('.earth-globe-card .absolute.top-2 > div button').click()",
            )
            await until(
              "document.querySelector('.earth-globe-card .absolute.top-2 .font-mono')?.textContent==='203.0.*.*'",
            )
          }
        }
        await run(
          "document.querySelector('.earth-globe-card .absolute.top-2 button[role=combobox]').click()",
        )
        await until(
          "!!document.querySelector('.floating-menu-panel[role=listbox] .floating-menu-option')",
        )
        const menu = await run(
          `(()=>{const e=document.querySelector('.floating-menu-panel[role=listbox]');return [getComputedStyle(e).borderTopLeftRadius,getComputedStyle(e.querySelector('.floating-menu-option')).borderTopLeftRadius]})()`,
        )
        const e = baseRadii(theme)
        assert.deepEqual(menu, [px(e.menu), px(e.option)], theme)
        await run(
          "document.querySelector('.earth-globe-card .absolute.top-2 button[role=combobox]').click()",
        )
        await until("!document.querySelector('.floating-menu-panel[role=listbox]')")
      }
      // A full IPv6 address is much longer than IPv4. Keep the eye button and
      // every address character inside the same responsive label.
      await run("radiusStore.setItem('config/earth-ip-info-api','i5p.com')")
      await until(
        "document.querySelector('.earth-globe-card .absolute.top-2 .font-mono')?.textContent.includes('****')",
      )
      await run("document.querySelector('.earth-globe-card .absolute.top-2 > div button').click()")
      await until(
        "document.querySelector('.earth-globe-card .absolute.top-2 .font-mono')?.textContent==='2001:db8:abcd:ef01:2345:6789:abcd:ef01'",
      )
      const ipv6 = await run(readOverview)
      assert(
        ipv6.contained && ipv6.ipContentsFit && !ipv6.overflow,
        JSON.stringify({ width, ipv6 }),
      )
      await run(
        "document.querySelector('.earth-globe-card .absolute.top-2 > div button').click();radiusStore.setItem('config/earth-ip-info-api','myip.la')",
      )
      await until(
        "document.querySelector('.earth-globe-card .absolute.top-2 .font-mono')?.textContent==='203.0.*.*'",
      )
      await run("location.hash='#/settings?section=backendSettings'")
      await until(
        "!![...document.querySelectorAll('.setting-action.btn')].find(e=>e.getClientRects().length)",
      )
      for (const theme of themes) {
        await run(`radiusStore.setItem('config/default-theme','${theme}')`)
        await until(`document.documentElement.dataset.theme==='${theme}'`)
        const e = baseRadii(theme),
          a = await run(readSettings)
        assert(
          a.grid.length && a.buttons.length && a.selects.length && a.toggles.length,
          JSON.stringify({ theme, a }),
        )
        assert(
          a.grid.every((r) => r === px(e.outer)),
          JSON.stringify({ theme, a }),
        )
        assert(
          a.buttons.every((r) => r === px(e.action)),
          JSON.stringify({ theme, a }),
        )
        assert(
          a.selects.every((r) => r === px(e.select)),
          JSON.stringify({ theme, a }),
        )
        assert(
          a.toggles.every(
            (r) =>
              r ===
              (theme === 'light' || theme === 'dark'
                ? `${11 * scale + 1}px`
                : px(e.switch, theme.startsWith('carbon'))),
          ),
          JSON.stringify({ theme, a }),
        )
        assert(!a.overflow, JSON.stringify({ theme, a }))
      }
      console.log(
        `${width}×${height} / ${scale * 100}%: six themes, four languages, matched IP controls, card radii, privacy and settings passed`,
      )
      if (process.env.RADIUS_SCREENSHOTS) {
        await run(
          "radiusStore.setItem('config/default-theme','glacier-dark');radiusStore.setItem('config/language','zh-CN');location.hash='#/overview'",
        )
        await until(
          `document.documentElement.dataset.theme==='glacier-dark' && !!document.querySelector('${overviewSelector}') && !document.querySelector('.page-enter-active,.page-leave-active')`,
        )
        await sleep(250)
        await page.screenshot(`${process.env.RADIUS_SCREENSHOTS}/radius-overview-${width}.png`)
      }
    } finally {
      await page.close()
    }
  }
} finally {
  await harness.close()
}
