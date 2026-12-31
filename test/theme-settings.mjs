import assert from 'node:assert/strict'
import { waitFor } from './lib/cdp.mjs'

export async function checkThemeSettings(harness) {
  const page = await harness.openProxiesPage({
    viewport: { width: 320, height: 640, mobile: true },
    settings: {
      'config/split-overview-page': 'true',
      'config/auto-ip-check': 'false',
      'config/auto-connection-check': 'false',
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
      'config/language': 'zh-CN',
      'config/auto-theme': 'false',
      'config/connection-display-style': 'card',
      'config/connection-card-group-key': 'host',
      'config/default-theme': 'carbon-dark',
      'config/dark-theme': 'carbon-dark',
      'config/custom-themes': JSON.stringify([
        { name: 'carbon-dark', '--color-base-100': '#123456', 'color-scheme': 'light' },
        { name: 'other' },
      ]),
    },
  })
  const run = page.evaluate
  const until = async (expr) =>
    assert.notEqual(await waitFor(() => run(expr), { timeout: 8000 }), null, expr)
  try {
    await until(
      "getComputedStyle(document.querySelector('#app-content')).backgroundColor==='rgb(18, 52, 86)'",
    )
    const prepare = async () => {
      const s = await import('/src/store/settings.ts')
      const { DEFAULT_THEME } = await import('/src/constant/index.ts')
      const { themeColorScheme } = await import('/src/helper/theme.ts')
      const { i18n } = await import('/src/i18n/index.ts')
      const frame = document.createElement('iframe')
      frame.hidden = true
      document.body.append(frame)
      const storage = frame.contentWindow.localStorage
      const set = (key, value) => storage.setItem('config/' + key, value)
      const send = (color, scheme) =>
        set(
          'custom-themes',
          JSON.stringify([
            { ...DEFAULT_THEME, name: 'Later', '--color-base-100': color, 'color-scheme': scheme },
            ...original,
          ]),
        )
      const original = JSON.parse(storage['config/custom-themes'])
      const { echarts } = await import('/src/composables/use-echart.ts')
      const chart = () =>
        echarts.getInstanceByDom(document.querySelectorAll('.charts-card [_echarts_instance_]')[1])
      window.themeTest = { themeColorScheme, set, send, i18n, chart }
      s.defaultTheme.value = 'carbon-dark'
    }
    const lateSync = async () => {
      const { autoSyncSettings, syncSettingsFromCore } =
        await import('/src/helper/auto-import-settings.ts')
      const { defaultTheme, darkTheme } = await import('/src/store/settings.ts')
      const { driver } = await import('/src/assembly/driver/index.ts')
      const { nextTick } = await import(
        performance.getEntriesByType('resource').find((e) => e.name.includes('/deps/vue.js')).name
      )
      const system = driver().system
      const original = system.getStorage
      const originalAuto = autoSyncSettings.value
      const originalDefault = defaultTheme.value
      const originalDark = darkTheme.value
      const originalHash = localStorage.getItem('cache/auto-sync-settings-hash')
      const results = []
      const response = { 'config/default-theme': 'light', 'config/dark-theme': 'dark' }
      try {
        for (const scenario of ['disabled', 'newer-selection']) {
          autoSyncSettings.value = true
          defaultTheme.value = 'glacier-light'
          darkTheme.value = 'glacier-dark'
          await nextTick()
          let resolveRead
          system.getStorage = () =>
            new Promise((resolve) => {
              resolveRead = resolve
            })
          const pending = syncSettingsFromCore({ automatic: true, confirm: false })
          for (let attempt = 0; !resolveRead && attempt < 100; attempt++)
            await new Promise((resolve) => setTimeout(resolve, 10))
          if (!resolveRead) throw new Error('Sync read did not start')
          if (scenario === 'disabled') autoSyncSettings.value = false
          else defaultTheme.value = 'glacier-dark'
          await nextTick()
          resolveRead({ ...response })
          results.push([await pending, defaultTheme.value, darkTheme.value])
        }
        return results
      } finally {
        system.getStorage = original
        autoSyncSettings.value = originalAuto
        defaultTheme.value = originalDefault
        darkTheme.value = originalDark
        if (originalHash === null) localStorage.removeItem('cache/auto-sync-settings-hash')
        else localStorage.setItem('cache/auto-sync-settings-hash', originalHash)
      }
    }
    assert.deepEqual(await run(`(${lateSync})()`), [
      [false, 'glacier-light', 'glacier-dark'],
      [false, 'glacier-dark', 'glacier-dark'],
    ])
    await run(`(${prepare})()`)
    await until(
      "document.documentElement.dataset.theme==='carbon-dark' && getComputedStyle(document.querySelector('#app-content')).backgroundColor==='rgb(24, 26, 34)'",
    )
    await run("themeTest.set('default-theme','Later')")
    await until("document.documentElement.dataset.theme==='light'")
    assert.equal(await run("localStorage['config/default-theme']"), 'Later')
    await run("themeTest.send('#112233','dark')")
    await until(
      "document.documentElement.dataset.theme==='Later' && themeTest.themeColorScheme.value==='dark'",
    )
    await run("location.hash='#/overview'")
    await until(
      "document.querySelectorAll('.charts-card [_echarts_instance_]').length===3 && themeTest.chart()?.getOption()?.series[0].color==='rgba(245, 245, 247, 0.6)'",
    )
    await run("themeTest.previous=themeTest.chart();themeTest.send('#abcdef','light')")
    await until(
      "themeTest.previous===themeTest.chart() && themeTest.chart().getOption().series[0].color==='rgba(29, 29, 31, 0.6)'",
    )
    await until(
      `themeTest.themeColorScheme.value==='light' && document.querySelector('meta[name=theme-color]').content==='rgb(171, 205, 239)' && document.documentElement.style.getPropertyValue('--status-bar-tint')==='rgb(171, 205, 239)'`,
    )
    assert.equal(await run("localStorage['config/default-theme']"), 'Later')
    await run("document.documentElement.style.fontSize='125%'")
    for (const route of ['connections', 'logs']) {
      await run(`location.hash='#/${route}'`)
      await until(
        `document.querySelectorAll('.filter-grid .select').length===2 && ${route === 'connections' ? "!!document.querySelector('.filter-sort')" : "!document.querySelector('.filter-sort')"}`,
      )
      if (route === 'connections')
        await until(
          "!!document.querySelector('.filter-actions button:enabled') && !document.querySelector('.filter-actions button:disabled')",
        )
      const geometry = () => {
        const grid = document.querySelector('.filter-grid')
        const [top, bottom] = [...grid.querySelectorAll('.select')].map((el) =>
          el.getBoundingClientRect(),
        )
        const search = grid.querySelector('.input').getBoundingClientRect()
        const hit = [...grid.querySelectorAll('.select,.btn-sm,.input,input')].every((el) => {
          const r = el.getBoundingClientRect()
          return (
            r.width > 0 &&
            r.x >= 0 &&
            r.right <= innerWidth &&
            el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
          )
        })
        return (
          hit &&
          top.x === bottom.x &&
          top.right === bottom.right &&
          search.left >= bottom.right - 1 &&
          [...grid.querySelectorAll('.select span')].every(
            (span) => span.scrollWidth <= span.clientWidth,
          )
        )
      }
      await until(`(${geometry})()`)
    }
    await run("location.hash='#/settings?section=generalSettings'")
    await until("!!document.querySelector('[id$=defaultTheme] .join .btn')")
    await run(
      `(async()=>{const { activeBackend } = await import('/src/store/setup.ts'); activeBackend.value.label='NanoPi M5 · Home Gateway · Extremely long hostname.example.test';document.querySelector('[id$=defaultTheme]').scrollIntoView({block:'center'})})()`,
    )
    const settingsGeometry = () => {
      const row = document.querySelector('[id$=defaultTheme]')
      const title = document.querySelector('.settings-heading [role=combobox] span')
      if (!row || !title) return false
      const r = row.getBoundingClientRect()
      const controls = [...row.querySelectorAll('.join button')]
      return (
        title.scrollWidth <= title.clientWidth + 1 &&
        controls.length === 2 &&
        controls.every((el) => {
          const box = el.getBoundingClientRect()
          return (
            box.width > 0 &&
            box.left >= r.left - 1 &&
            box.right <= r.right + 1 &&
            el.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2))
          )
        })
      )
    }
    await until(`(${settingsGeometry})()`)
    await run("document.querySelector('[id$=defaultTheme] .join .btn').click()")
    await until("!!document.querySelector('.modal-open input[type=color]')")
    for (const locale of ['en-US', 'zh-CN', 'zh-TW', 'ru-RU']) {
      await run(`themeTest.i18n.global.locale.value='${locale}'`)
      await until(
        `[...Object.values(themeTest.i18n.global.messages.value['${locale}'].themeEditor)].every(label=>document.querySelector('.modal-open').textContent.includes(label))`,
      )
    }
    await run("document.querySelector('.modal-open .dialog-footer .btn-primary').click()")
    await until("!!JSON.parse(localStorage['config/custom-themes'])[0].id")
    assert.deepEqual(await run("JSON.parse(localStorage['config/custom-themes']).map(t=>t.name)"), [
      'Later',
      'carbon-dark',
      'other',
    ])
    console.log('Theme storage, live edits, four locales and enlarged mobile controls passed.')
  } finally {
    await page.close()
  }
}
