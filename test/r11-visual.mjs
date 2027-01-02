import assert from 'node:assert/strict'
import { waitFor } from './lib/cdp.mjs'
import { startHarness } from './lib/harness.mjs'

// Composite translucent text over the rendered card before comparing luminance.
const contrast = (background, foreground) => {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1
  const ctx = canvas.getContext('2d')
  const luminance = (...colors) => {
    ctx.clearRect(0, 0, 1, 1)
    for (const color of colors) {
      ctx.fillStyle = color
      ctx.fillRect(0, 0, 1, 1)
    }
    const rgb = [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3).map((x) => {
      const v = x / 255
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
    })
    return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722
  }
  const a = luminance(background)
  const b = luminance(background, foreground)
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

const h = await startHarness({ groups: 3, nodes: 6, connections: 2 })
const counts = [
  14496, 7344, 7025, 3424, 3238, 1444, 1214, 1078, 1000, 856, 645, 333, 272, 206, 179, 139,
]
const rules = counts.map((hitCount, index) => ({
  uuid: String(index),
  index,
  type: 'GeoSite',
  payload: 'demo-' + index,
  proxy: 'DIRECT',
  size: 1,
  extra: { disabled: false, hitCount, missCount: 0, hitAt: '', missAt: '' },
}))
const themes = ['light', 'dark', 'glacier-light', 'glacier-dark', 'carbon-light', 'carbon-dark']
try {
  await h.setMockControl({ rules })
  const p = await h.openProxiesPage({
    viewport: { width: 390, height: 844, mobile: true },
    settings: {
      'config/language': 'zh-CN',
      'config/appearance-mode': 'auto',
      'config/default-theme': 'light',
      'config/dark-theme': 'light',
      'config/check-upgrade-core': 'false',
      'config/auto-ip-check': 'false',
      'config/auto-connection-check': 'false',
      'config/split-overview-page': 'true',
      'config/overview-card-order': JSON.stringify(
        [
          'ChartsCard',
          'NetworkCard',
          'EarthGlobeCard',
          'TopologyCharts',
          'ProviderTrafficOverview',
          'ConnectionHistory',
          'RuleHitCountCard',
        ].map((card) => ({ card, visible: card === 'RuleHitCountCard' })),
      ),
    },
  })
  try {
    const run = p.evaluate
    const until = async (expr) =>
      assert.notEqual(await waitFor(() => run(expr), { timeout: 10000 }), null, expr)
    await run(
      "(()=>{const frame=document.createElement('iframe');frame.hidden=true;document.body.append(frame);window.themeStorage=frame.contentWindow.localStorage})()",
    )
    await run(
      "themeStorage.setItem('config/split-overview-page','false');location.hash='#/settings?section=generalSettings'",
    )
    await until("!!document.querySelector('[id$=defaultTheme] .join button')")
    for (const theme of themes) {
      await run(
        `themeStorage.setItem('config/default-theme', ${JSON.stringify(theme)});themeStorage.setItem('config/dark-theme',${JSON.stringify(theme)})`,
      )
      await until(`document.documentElement.dataset.theme===${JSON.stringify(theme)}`)
      const geometry = () => {
        const group = document.querySelector('[id$=defaultTheme] .join')
        const [select, plus] = group.querySelectorAll('button')
        const dark = document.querySelector('[id$=darkTheme] [role=combobox]')
        const mode = document.querySelector('[id$=autoSwitchTheme] [role=radiogroup]')
        const checked = mode?.querySelector('[aria-checked=true]')
        const a = group.getBoundingClientRect(),
          b = dark.getBoundingClientRect()
        return {
          radii: [
            getComputedStyle(select).borderTopLeftRadius,
            getComputedStyle(select).borderTopRightRadius,
            getComputedStyle(plus).borderTopLeftRadius,
            getComputedStyle(plus).borderTopRightRadius,
          ],
          aligned: Math.abs(a.x - b.x) < 1 && Math.abs(a.right - b.right) < 1,
          switched:
            mode?.querySelectorAll('[role=radio]').length === 3 &&
            checked?.dataset.mode === 'auto' &&
            getComputedStyle(mode).borderRadius ===
              (document.documentElement.dataset.theme.startsWith('glacier') ? '999px' : '11px'),
          toolbar: [...document.querySelectorAll('.settings-heading .btn-circle svg')].every(
            (e) => Number.parseFloat(getComputedStyle(e).width) === 20,
          ),
          statusRemoved: !document.querySelector(
            '.settings-heading-backend,.settings-heading-separator',
          ),
        }
      }
      // Verify the replacement control is available and uses the current theme shape.
      await until(`(${geometry})().switched`)
      const actual = await run(`(${geometry})()`)
      const radius = theme.startsWith('glacier') ? '999px' : '10px'
      assert.deepEqual(actual, {
        radii: [radius, '0px', '0px', radius],
        aligned: true,
        switched: true,
        toolbar: true,
        statusRemoved: true,
      })
      if (process.env.R11_SCREENSHOTS)
        await p.screenshot(`${process.env.R11_SCREENSHOTS}/r11-${theme}-settings.png`)
    }
    await run(
      "themeStorage.setItem('config/split-overview-page','true');location.hash='#/settings'",
    )
    await until("!!document.querySelector('main footer .footer-wordmark')")
    assert.deepEqual(
      await run(`(() => {
      const link=document.querySelector('footer .footer-revision')
      return [link.href,link.title.endsWith('-'+link.innerText),!!document.querySelector('footer .footer-wordmark').closest('a')]
    })()`),
      ['https://github.com/spadesv/zashboard/blob/main/CHANGELOG.md', true, false],
    )
    const footer = () => {
      const el = document.querySelector('main footer'),
        div = el.querySelector('.footer-divider'),
        brand = el.querySelector('.footer-wordmark'),
        row = el.querySelector('.footer-brand'),
        badge = el.querySelector('.footer-revision'),
        credits = el.querySelector('.credits')
      const center = (e) => {
        const r = e.getBoundingClientRect()
        return r.x + r.width / 2
      }
      const page = el.getBoundingClientRect()
      return {
        logo: brand.querySelector('svg').getBoundingClientRect().width,
        text: getComputedStyle(brand).fontSize,
        line: getComputedStyle(div).width,
        lineRendered: Math.abs(div.getBoundingClientRect().width - 72) < 0.01,
        centered:
          Math.abs(center(div) - (page.x + page.width / 2)) < 0.5 &&
          Math.abs(center(credits) - center(div)) < 0.5,
        optical: Math.abs(center(row) - center(credits) - 10) < 0.5,
        revisionSize: getComputedStyle(badge).fontSize,
        revisionHeight: badge.getBoundingClientRect().height,
        creditSize: getComputedStyle(credits).fontSize,
        credit: credits.innerText.trim().replace(/\s+/g, ' '),
        title: getComputedStyle(document.querySelector('.settings-heading-name')).fontSize,
      }
    }
    assert.deepEqual(await run(`(${footer})()`), {
      logo: 14,
      text: '15px',
      line: '72px',
      lineRendered: true,
      centered: true,
      optical: true,
      revisionSize: '11px',
      revisionHeight: 18,
      creditSize: '11px',
      credit: 'Zephyruso · Fork by SpadesV · MIT',
      title: '20px',
    })
    assert.deepEqual(
      await run(`(() => {
        const badge = document.querySelector('.footer-revision')
        const row = badge.parentElement
        const clone = badge.cloneNode(false)
        clone.style.visibility = 'hidden'
        badge.replaceWith(clone)
        const measure = revision => {
          clone.textContent = 'r'
          for (const digit of revision.slice(1)) {
            const span = document.createElement('span')
            span.className = 'revision-digit'
            // Preserve scoped styling on synthetic digit nodes.
            for (const name of badge.getAttributeNames()) {
              if (name.startsWith('data-v-')) span.setAttribute(name, '')
            }
            span.textContent = digit
            clone.append(span)
          }
          return clone.getBoundingClientRect().width
        }
        try {
          const widths = ['r12', 'r26', 'r99', 'r100'].map(measure)
          clone.textContent = 'v3.31.0-development-version-with-a-very-long-build-identifier'
          const long = clone.getBoundingClientRect()
          const rowRect = row.getBoundingClientRect()
          return [
            widths[0] === widths[1] && widths[1] === widths[2],
            widths[3] > widths[2],
            clone.scrollWidth > clone.clientWidth,
            long.right <= innerWidth && rowRect.right <= innerWidth,
            getComputedStyle(clone).textOverflow === 'ellipsis',
          ]
        } finally {
          clone.replaceWith(badge)
        }
      })()`),
      [true, true, true, true, true],
    )
    if (process.env.R11_SCREENSHOTS)
      await p.screenshot(`${process.env.R11_SCREENSHOTS}/r11-footer.png`)
    await run("location.hash='#/overview'")
    await until(
      "!!document.querySelector('[data-page-swipe-ignore] [_echarts_instance_]') && document.body.innerText.includes('规则命中统计')",
    )
    await run('document.fonts.ready')
    await until(
      "(() => { const r = document.querySelector('[data-page-swipe-ignore] [_echarts_instance_]')?.getBoundingClientRect(); return r && r.x >= 0 && r.right <= innerWidth && r.width > 200 })()",
    )
    await new Promise((resolve) => setTimeout(resolve, 1200))
    if (process.env.R11_SCREENSHOTS)
      await p.screenshot(`${process.env.R11_SCREENSHOTS}/r11-rule-count.png`)
    await run(`themeStorage.setItem('config/overview-card-order', JSON.stringify(
      JSON.parse(localStorage['config/overview-card-order']).map(item =>
        item.card === 'ChartsCard' ? { ...item, visible: true } : item)
    ))`)
    // The compact toolbar is also used at tablet widths. Exercise real
    // pointer media queries rather than assuming a mobile viewport is touch.
    for (const [width, height, touch, expected] of [
      [768, 1024, true, 20],
      [834, 1194, true, 20],
      [844, 390, true, 20],
      [834, 1194, false, 16],
    ]) {
      await p.call('Emulation.setDeviceMetricsOverride', {
        width,
        height,
        deviceScaleFactor: 1,
        mobile: touch,
      })
      await p.call('Emulation.setTouchEmulationEnabled', {
        enabled: touch,
        ...(touch ? { maxTouchPoints: 5 } : {}),
      })
      await run("location.hash='#/settings?section=generalSettings'")
      await until(
        `innerWidth === ${width} && matchMedia('(pointer: coarse)').matches === ${touch} && !!document.querySelector('[id$=defaultTheme] .join button') && document.querySelectorAll('.settings-heading .btn-circle svg').length === 3`,
      )
      const controls =
        await run(`[...document.querySelectorAll('.settings-heading .btn-circle')].map(button => ({
        icon: Number.parseFloat(getComputedStyle(button.querySelector('svg')).width),
        target: Number.parseFloat(getComputedStyle(button).width),
      }))`)
      assert.equal(controls.length, 3)
      assert.deepEqual(
        controls,
        [
          { icon: 20, target: 36 },
          { icon: expected, target: 36 },
          { icon: expected, target: 36 },
        ],
        `Compact toolbar at ${width}×${height}, touch=${touch}`,
      )
    }
    // Desktop navigation must use the same theme shape as segmented controls.
    await p.call('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    })
    await p.call('Emulation.setTouchEmulationEnabled', { enabled: false })
    await run("themeStorage.setItem('config/is-sidebar-collapsed', 'false')")
    await run("location.hash='#/settings?section=backendSettings'")
    await until(
      "!!document.querySelector('aside h1') && !!document.querySelector('aside .nav-item')",
    )
    for (const theme of themes) {
      await run(
        `themeStorage.setItem('config/default-theme', ${JSON.stringify(theme)});themeStorage.setItem('config/dark-theme', ${JSON.stringify(theme)})`,
      )
      await until(`document.documentElement.dataset.theme===${JSON.stringify(theme)}`)
      const radius = theme.startsWith('glacier')
        ? '999px'
        : theme.startsWith('carbon')
          ? '13px'
          : '12px'
      for (const route of ['overview', 'proxies', 'connections', 'logs', 'rules', 'settings']) {
        await run(`location.hash='#/${route}'`)
        await until(
          route === 'settings'
            ? "!!document.querySelector('aside.sidebar h1') && !!document.querySelector('aside.sidebar .nav-item[aria-current=page]') && document.querySelectorAll('.sidebar').length===1"
            : `!!document.querySelector('.sidebar .nav-item.router-link-active[data-nav-key="${route}"]') && !!document.querySelector('.mobile-topbar')`,
        )
        if (route === 'overview') {
          await until(
            "document.querySelector('.overview-heading-version')?.getAttribute('aria-label')?.startsWith('Mihomo ') && !!document.querySelector('.overview-heading-version svg')",
          )
          assert.equal(
            await run(
              "!!document.querySelector('.overview-heading-version').closest('a') || !!document.querySelector('.sidebar a.backend-version')",
            ),
            false,
          )
          assert.equal(
            await run("getComputedStyle(document.querySelector('.mobile-topbar')).backdropFilter"),
            'blur(20px) saturate(1.8)',
          )
          assert.equal(
            await run(
              "!!document.querySelector('.sidebar input[role=combobox]') && !document.querySelector('.sidebar .backend-version')",
            ),
            true,
          )
          if (theme === 'glacier-light') {
            await until(
              "document.querySelectorAll('.charts-card .overview-secondary').length === 3 && !!document.querySelector('.base-container > .uppercase')",
            )
            const secondaryContrast = (contrast) => {
              const labels = document.querySelectorAll('.charts-card .overview-secondary')
              const title = document.querySelector('.base-container > .uppercase')
              return [title, ...labels].map((label) => {
                const background = getComputedStyle(label.parentElement).backgroundColor
                const color = getComputedStyle(label).color
                return { background, color, ratio: contrast(background, color) }
              })
            }
            const samples = await run(`(${secondaryContrast})(${contrast})`)
            assert.deepEqual(
              samples.map((s) => s.background),
              ['rgb(255, 255, 255)', ...Array(3).fill('rgb(242, 242, 246)')],
            )
            for (const sample of samples) {
              assert.equal(sample.color, 'rgba(60, 60, 67, 0.75)')
              assert.ok(sample.ratio >= 4.5, JSON.stringify(sample))
            }
            console.log(
              'Glacier Light secondary text contrast',
              samples.map((s) => s.ratio.toFixed(2)),
            )
          }
          if (theme.startsWith('carbon')) {
            await until(
              "document.querySelector('.sidebar [aria-current=page]').getAnimations().every(a=>a.transitionProperty!=='color')",
            )
            const nav = await run(`(()=>{
              const style=selector=>getComputedStyle(document.querySelector('.sidebar '+selector))
              return [style('.nav-indicator').backgroundColor,style('[aria-current=page]').color,style('[aria-current=page] .nav-item-icon').color]
            })()`)
            assert.deepEqual(
              nav,
              theme === 'carbon-dark'
                ? ['rgba(0, 0, 0, 0)', 'rgb(170, 179, 255)', 'rgb(139, 149, 255)']
                : ['rgba(0, 0, 0, 0)', 'rgb(61, 73, 214)', 'rgb(79, 91, 234)'],
            )
          }
        }
        const actual = await run(`(()=> {
          const sidebar = document.querySelector('.sidebar')
          const nav = sidebar.querySelector('.nav-item')
          const indicator = sidebar.querySelector('.nav-indicator')
          const root = document.querySelector('${route === 'settings' ? 'aside' : '.mobile-topbar'}')
          const radius = e => getComputedStyle(e).borderTopLeftRadius
          const controls = [...root.querySelectorAll('.btn:not(.btn-circle,.btn-square,.join-item),.input:not(.join-item),.select:not(.join-item),.nav-menu-horizontal .nav-item,.nav-menu-horizontal .nav-indicator')]
            .filter(e => e.getBoundingClientRect().width > 0)
          const heading = root.querySelector('h1')
          const search = root.querySelector('.input')
          const menu = root.querySelector('nav')
          return {
            nav: radius(nav),
            indicator: radius(indicator),
            capsule: controls.every(e => Number.parseFloat(radius(e)) >= 999),
            title: heading?.textContent.trim(),
            headingAligned: heading && menu ? Math.abs(heading.getBoundingClientRect().left - menu.getBoundingClientRect().left) < 1 : undefined,
            searchAligned: search && menu ? (() => {
              const a=search.getBoundingClientRect(), b=menu.querySelector('.nav-item').getBoundingClientRect()
              return Math.abs(a.left-b.left)<1 && Math.abs(a.right-b.right)<1 && a.height===32
            })() : undefined,
            searchAdjacent: heading ? heading.nextElementSibling?.contains(search) : undefined,
            menuRadius: menu ? radius(menu.querySelector('.nav-item')) : undefined,
            menuIndicator: menu ? radius(menu.querySelector('.nav-indicator')) : undefined,
          }
        })()`)
        assert.equal(actual.nav, radius, `${theme} ${route} sidebar`)
        assert.equal(actual.indicator, radius, `${theme} ${route} sidebar indicator`)
        if (theme.startsWith('glacier')) assert(actual.capsule, `${theme} ${route} controls`)
        if (route === 'settings') {
          assert.equal(actual.title, '设置')
          assert.equal(actual.headingAligned, true)
          assert.equal(actual.searchAligned, true)
          assert.equal(actual.searchAdjacent, true)
          assert.equal(actual.menuRadius, radius)
          assert.equal(actual.menuIndicator, radius)
        }
      }
    }
    // Check the remaining special controls, not just the common toolbar.
    for (const theme of ['glacier-light', 'carbon-light']) {
      await run(
        `themeStorage.setItem('config/default-theme', ${JSON.stringify(theme)});themeStorage.setItem('config/dark-theme', ${JSON.stringify(theme)})`,
      )
      await until(`document.documentElement.dataset.theme===${JSON.stringify(theme)}`)
      await run("location.hash='#/settings?section=backendSettings'")
      await until("!!document.querySelector('main .toggle:not(:checked):not(:disabled)')")
      const switchContrast = (contrast) => {
        const toggle = document.querySelector('main .toggle:not(:checked):not(:disabled)')
        const sample = document.createElement('span')
        sample.style.backgroundColor =
          document.documentElement.dataset.theme === 'glacier-light'
            ? '#8e8e93'
            : 'color-mix(in srgb, var(--color-base-300) 55%, var(--color-base-content))'
        document.body.append(sample)
        const expected = getComputedStyle(sample).backgroundColor
        sample.remove()
        if (getComputedStyle(toggle).backgroundColor !== expected) return 0
        return contrast(
          getComputedStyle(toggle).backgroundColor,
          getComputedStyle(toggle, '::before').backgroundColor,
        )
      }
      await until(`(${switchContrast})(${contrast}) >= 3`)
      // The disabled switch must retain the theme shape without enabling it.
      await run("themeStorage.setItem('config/check-upgrade-core', 'true')")
      await until("!!document.querySelector('main .toggle:disabled')")
      assert.equal(
        await run("getComputedStyle(document.querySelector('main .toggle:disabled')).borderRadius"),
        theme.startsWith('glacier') ? '999px' : '8px',
      )
      await run(
        "themeStorage.setItem('config/check-upgrade-core', 'false');themeStorage.setItem('config/proxy-folder-mode-setting', 'on');themeStorage.setItem('config/proxy-card-size', 'small');location.hash='#/proxies'",
      )
      await until(
        "!!document.querySelector('.mobile-folder-topbar button.group') && !!document.querySelector('[data-group-name] .collapse-motion-header')",
      )
      assert.equal(
        await run(
          "getComputedStyle(document.querySelector('.mobile-folder-topbar button.group')).borderRadius",
        ),
        theme.startsWith('glacier') ? '999px' : '8px',
      )
      await run(
        "(()=>{const card=document.querySelector('[data-group-name]');if(!card.querySelector('.collapse-motion-open'))card.querySelector('.collapse-motion-header').click()})()",
      )
      await until("!!document.querySelector('.collapse-motion-content .latency-tag')")
      assert.equal(
        await run(
          "getComputedStyle(document.querySelector('.collapse-motion-content .latency-tag')).borderRadius",
        ),
        theme.startsWith('glacier') ? '999px' : '6px',
      )
      await run("location.hash='#/connections'")
      await until("!!document.querySelector('[data-value=allConnections]')")
      await run("document.querySelector('[data-value=activeConnections]').click()")
      await until(
        "document.querySelector('[data-value=activeConnections]').getAttribute('aria-selected')==='true'",
      )
      await run("document.querySelector('[data-value=allConnections]').click()")
      await until(
        "document.querySelector('[data-value=allConnections]').getAttribute('aria-selected')==='true'",
      )
      await run("document.querySelector('[data-value=allConnections]').click()")
      await until("!!document.querySelector('[role=menuitemradio]')")
      assert.equal(
        await run("getComputedStyle(document.querySelector('[role=menuitemradio]')).borderRadius"),
        theme.startsWith('glacier') ? '12px' : '9px',
      )
      await run("document.querySelector('[role=menuitemradio]').click()")
      await run("location.hash='#/proxies'")
      await until(
        "!![...document.querySelectorAll('.sidebar button')].find(e=>e.innerText.trim()==='perf')",
      )
      await run(
        "[...document.querySelectorAll('.sidebar button')].find(e=>e.innerText.trim()==='perf').click()",
      )
      await until(
        "!!document.querySelector('#app-content > .overlay-glass button[aria-expanded=false]')",
      )
      await run(
        "document.querySelector('#app-content > .overlay-glass button[aria-expanded=false]').click()",
      )
      await until(
        "!![...document.querySelectorAll('#app-content > .overlay-glass button')].find(e=>e.innerText.trim()==='升级内核')",
      )
      assert.deepEqual(
        await run(`(()=>{
        const button=document.querySelector('#app-content > .overlay-glass button[aria-expanded]')
        return [button.closest('.overlay-glass'),button].map(el=>getComputedStyle(el).borderRadius)
      })()`),
        theme.startsWith('glacier') ? ['20px', '12px'] : ['16px', '9px'],
      )
      const locked = await run(`(()=> {
        const e = [...document.querySelectorAll('#app-content > .overlay-glass button')].find(e=>e.innerText.trim()==='升级内核')
        const sample = document.createElement('span')
        sample.style.color = 'var(--color-error)'
        document.body.append(sample)
        const color = getComputedStyle(sample).color
        sample.remove()
        return [e.disabled, getComputedStyle(e.querySelector('svg')).color === color, !!e.querySelector('.upgrade-available-indicator')]
      })()`)
      assert.deepEqual(locked, [true, true, false])
      await run("document.body.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}))")
      await until("!document.querySelector('#app-content > .overlay-glass')")
    }
    console.log(
      'Six themes: mobile and desktop navigation, controls, contrast, quick actions and footer passed.',
    )
  } finally {
    await p.close()
  }
} finally {
  await h.close()
}
