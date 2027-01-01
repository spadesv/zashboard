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
      'config/appearance-mode': 'light',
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
      const chart = (index = 1) =>
        echarts.getInstanceByDom(
          document.querySelectorAll('.charts-card [_echarts_instance_]')[index],
        )
      window.themeTest = { themeColorScheme, set, send, i18n, chart, defaultTheme: s.defaultTheme }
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
        for (const scenario of ['disabled', 'newer-selection', 'partial-definition']) {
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
          else defaultTheme.value = scenario === 'partial-definition' ? 'other' : 'glacier-dark'
          await nextTick()
          resolveRead(
            scenario === 'partial-definition' ? { 'config/custom-themes': '[]' } : { ...response },
          )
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
      [false, 'other', 'glacier-dark'],
    ])
    assert.ok(
      await run("JSON.parse(localStorage['config/custom-themes']).some(t => t.name === 'other')"),
    )
    const lateImport = async () => {
      const { autoImportSettings, importSettingsFromUrl } =
        await import('/src/helper/auto-import-settings.ts')
      const { defaultTheme } = await import('/src/store/settings.ts')
      const { nextTick } = await import(
        performance.getEntriesByType('resource').find((e) => e.name.includes('/deps/vue.js')).name
      )
      const originalFetch = window.fetch
      const originalAuto = autoImportSettings.value
      const originalDefault = defaultTheme.value
      const originalHash = localStorage.getItem('cache/auto-import-settings-hash')
      const result = []
      try {
        autoImportSettings.value = true
        defaultTheme.value = 'glacier-light'
        await nextTick()
        let release
        window.fetch = () =>
          new Promise((resolve) => {
            release = resolve
          })
        const pending = importSettingsFromUrl({ confirm: false })
        defaultTheme.value = 'other'
        await nextTick()
        release(Response.json({ 'config/custom-themes': '[]' }))
        result.push(
          await pending,
          defaultTheme.value,
          JSON.parse(localStorage['config/custom-themes']).some((t) => t.name === 'other'),
        )
        let requestSignal
        window.fetch = (_url, { signal }) =>
          new Promise((_, reject) => {
            requestSignal = signal
            signal.addEventListener(
              'abort',
              () => reject(new DOMException('Aborted', 'AbortError')),
              { once: true },
            )
          })
        const start = performance.now()
        result.push(
          await importSettingsFromUrl({ confirm: false }),
          requestSignal.aborted,
          performance.now() - start >= 9900,
        )
        return result
      } finally {
        window.fetch = originalFetch
        autoImportSettings.value = originalAuto
        defaultTheme.value = originalDefault
        if (originalHash === null) localStorage.removeItem('cache/auto-import-settings-hash')
        else localStorage.setItem('cache/auto-import-settings-hash', originalHash)
      }
    }
    assert.deepEqual(await run(`(${lateImport})()`), [false, 'other', true, false, true, true])
    const startupConflicts = async () => {
      const sync = await import('/src/helper/auto-import-settings.ts')
      const { driver } = await import('/src/assembly/driver/index.ts')
      const system = driver().system
      const getStorage = system.getStorage
      const fetch = window.fetch
      const flags = [sync.autoImportSettings, sync.autoSyncSettings, sync.skipSyncSettingsConfirm]
      const previous = flags.map((flag) => flag.value)
      const udp = 'config/auto-disconnect-idle-udp'
      const theme = 'config/default-theme'
      const saved = [
        udp,
        theme,
        'cache/auto-sync-settings-hash',
        'cache/auto-import-settings-hash',
      ].map((key) => [key, localStorage.getItem(key)])
      try {
        for (const flag of flags) flag.value = true
        let reads = 0
        system.getStorage = async () => {
          reads++
          return { [theme]: 'glacier-dark' }
        }
        window.fetch = async () => {
          localStorage.setItem(theme, 'carbon-light')
          return Response.json({ [theme]: 'dark' })
        }
        await sync.loadStartupSettings()
        const selected = localStorage.getItem(theme)

        localStorage.setItem(udp, 'false')
        system.getStorage = async () => {
          localStorage.setItem(udp, 'true')
          return { [udp]: 'false' }
        }
        const applied = await sync.syncSettingsFromCore({ automatic: true, confirm: false })
        return [reads, selected, applied, localStorage.getItem(udp)]
      } finally {
        window.fetch = fetch
        system.getStorage = getStorage
        flags.forEach((flag, index) => (flag.value = previous[index]))
        for (const [key, value] of saved) {
          if (value === null) localStorage.removeItem(key)
          else localStorage.setItem(key, value)
        }
      }
    }
    assert.deepEqual(await run(`(${startupConflicts})()`), [1, 'carbon-light', false, 'true'])
    const appearanceBackups = async () => {
      const { appearanceMode, defaultTheme, darkTheme } = await import('/src/store/settings.ts')
      const { applyDashboardSettingsToStorage } = await import('/src/helper/dashboard-settings.ts')
      const sync = await import('/src/helper/auto-import-settings.ts')
      const { driver } = await import('/src/assembly/driver/index.ts')
      const { nextTick } = await import(
        performance.getEntriesByType('resource').find((e) => e.name.includes('/deps/vue.js')).name
      )
      const system = driver().system
      const originalRead = system.getStorage
      const originalFetch = window.fetch
      const savedMode = appearanceMode.value
      const savedThemes = [defaultTheme.value, darkTheme.value]
      const flags = [sync.autoSyncSettings, sync.autoImportSettings]
      const savedFlags = flags.map((flag) => flag.value)
      const hashes = ['cache/auto-sync-settings-hash', 'cache/auto-import-settings-hash'].map(
        (key) => [key, localStorage.getItem(key)],
      )
      const mode = 'config/appearance-mode'
      const old = 'config/auto-theme'
      const result = []
      try {
        for (const flag of flags) flag.value = true
        // A delayed old or new mode must not undo a fresh user selection.
        for (const [source, backup] of [
          ['core', { [old]: 'false' }],
          ['core', { [mode]: 'auto' }],
          ['url', { [old]: 'true' }],
          ['url', { 'config/custom-themes': '[]' }],
        ]) {
          appearanceMode.value = 'light'
          await nextTick()
          let release
          const pendingResponse = new Promise((resolve) => {
            release = resolve
          })
          system.getStorage = () => pendingResponse
          window.fetch = () => pendingResponse.then((data) => Response.json(data))
          const pending =
            source === 'core'
              ? sync.syncSettingsFromCore({ automatic: true, confirm: false })
              : sync.importSettingsFromUrl({ confirm: false })
          appearanceMode.value = 'dark'
          await nextTick()
          release(backup)
          result.push([await pending, appearanceMode.value, localStorage.getItem(mode)])
        }
        const before = [defaultTheme.value, darkTheme.value]
        for (const [data, expected] of [
          [{ [old]: 'false' }, 'light'],
          [{ [old]: 'true' }, 'auto'],
          [{ [old]: 'false', [mode]: 'dark' }, 'dark'],
          [{ [old]: 'false', [mode]: 'invalid' }, 'light'],
          [{ [mode]: 'invalid' }, 'auto'],
        ]) {
          applyDashboardSettingsToStorage(data)
          result.push([localStorage.getItem(mode), expected, localStorage.getItem(old)])
        }
        result.push([before, [defaultTheme.value, darkTheme.value]])
        return result
      } finally {
        system.getStorage = originalRead
        window.fetch = originalFetch
        // Restore storage and the reactive selection; import itself normally reloads.
        localStorage.setItem(mode, savedMode)
        appearanceMode.value = savedMode
        defaultTheme.value = savedThemes[0]
        darkTheme.value = savedThemes[1]
        flags.forEach((flag, index) => (flag.value = savedFlags[index]))
        for (const [key, value] of hashes) {
          if (value === null) localStorage.removeItem(key)
          else localStorage.setItem(key, value)
        }
      }
    }
    const appearanceResults = await run(`(${appearanceBackups})()`)
    assert.deepEqual(
      appearanceResults.slice(0, 4),
      Array.from({ length: 4 }, () => [false, 'dark', 'dark']),
    )
    assert.deepEqual(
      appearanceResults.slice(4, 9),
      ['light', 'auto', 'dark', 'light', 'auto'].map((mode) => [mode, mode, null]),
    )
    assert.deepEqual(appearanceResults[9][0], appearanceResults[9][1])
    console.log('Appearance migration and delayed old/new backup protection passed.')
    const actionStates = async () => {
      const { activeBackend } = await import('/src/store/setup.ts')
      const { isCoreUpdateAvailable } = await import('/src/assembly/version.ts')
      const { backendActions, menuBackendActions } = await import('/src/helper/backend-actions.ts')
      const oldPermission = activeBackend.value.allowCoreUpgrade
      const oldAvailable = isCoreUpdateAvailable.value
      try {
        isCoreUpdateAvailable.value = true
        return [false, true].map((allowed) => {
          activeBackend.value.allowCoreUpgrade = allowed
          const core = backendActions.value.find((a) => a.label === 'upgradeCore')
          const menu = menuBackendActions.value.find((a) => a.label === 'upgradeCore')
          return [core.locked, core.updateAvailable, menu.locked, menu.updateAvailable]
        })
      } finally {
        activeBackend.value.allowCoreUpgrade = oldPermission
        isCoreUpdateAvailable.value = oldAvailable
      }
    }
    assert.deepEqual(await run(`(${actionStates})()`), [
      [true, false, true, false],
      [false, true, false, true],
    ])
    const pausedChart = async () => {
      const vue = await import(
        performance.getEntriesByType('resource').find((e) => e.name.includes('/deps/vue.js')).name
      )
      const { default: RuleChart } = await import('/src/components/overview/RuleHitCountChart.vue')
      const { rules } = await import('/src/assembly/rules.ts')
      const { defaultTheme } = await import('/src/store/settings.ts')
      const { echarts } = await import('/src/composables/use-echart.ts')
      const oldRules = rules.value
      const oldTheme = defaultTheme.value
      const host = document.createElement('div')
      host.style.width = '280px'
      document.body.append(host)
      const vnode = vue.h(RuleChart, { type: 'hit' })
      vnode.appContext = document.querySelector('#app').__vue_app__._context
      const rule = (hitCount) => [{ type: 'Domain', payload: 'example.test', extra: { hitCount } }]
      const chart = () => echarts.getInstanceByDom(host.querySelector('[_echarts_instance_]'))
      const option = () => chart()?.getOption()
      const wait = async (predicate) => {
        const start = performance.now()
        while (!predicate()) {
          if (performance.now() - start > 5000) throw new Error('Rule chart did not render')
          await new Promise((r) => setTimeout(r, 20))
        }
      }
      try {
        defaultTheme.value = 'light'
        rules.value = rule(42)
        vue.render(vnode, host)
        await wait(
          () =>
            option()?.series[0].data[0] === 42 && option().xAxis[0].axisLabel.color === '#1d1d1f',
        )
        host.querySelector('button').click()
        rules.value = rule(99)
        defaultTheme.value = 'dark'
        await wait(() => option()?.xAxis[0].axisLabel.color === '#f5f5f7')
        const frozen = option().series[0].data[0]
        host.querySelector('button').click()
        await wait(() => option()?.series[0].data[0] === 99)
        const resumed = option().series[0].data[0]
        rules.value = Array.from({ length: 16 }, (_, i) => ({
          ...rule(i ? 7000 - i : 1410000)[0],
          payload: 'demo-' + i,
        }))
        await wait(() => option()?.series[0].data[0] === 1410000)
        const gaps = []
        for (const width of [220, 290, 330]) {
          host.style.width = width + 'px'
          chart().resize({ width })
          const labels = chart().getZr().storage.getDisplayList(true)
          const bounds = (text) => {
            const label = labels.find((item) => item.style?.text === text)
            if (!label) throw new Error('Missing rule chart label: ' + text)
            const rect = label.getBoundingRect().clone()
            rect.applyTransform(label.getComputedTransform())
            return rect
          }
          const tick = bounds('1,500,000')
          gaps.push(bounds('1410000').x - tick.x - tick.width)
        }
        return { frozen, resumed, gaps }
      } finally {
        vue.render(null, host)
        host.remove()
        rules.value = oldRules
        defaultTheme.value = oldTheme
      }
    }
    const { frozen, resumed, gaps } = await run(`(${pausedChart})()`)
    assert.deepEqual([frozen, resumed], [42, 99])
    assert.ok(
      gaps.every((gap) => gap > 0),
      'Rule values must clear the y-axis: ' + gaps,
    )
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
    for (const [theme, colors] of [
      ['carbon-light', ['#8b5cf6', '#3b82f6', '#16a34a']],
      ['carbon-dark', ['#a78bfa', '#60a5fa', '#34d399']],
      ['glacier-dark', ['#30d158', '#0091ff', '#aeaeb2']],
      ['glacier-light', ['#34c759', '#0088ff', '#646469']],
    ]) {
      await run(`themeTest.defaultTheme.value='${theme}'`)
      await until(
        `document.documentElement.dataset.theme==='${theme}' && themeTest.previous===themeTest.chart() && themeTest.chart().getOption().series[0].color.toLowerCase()==='${colors[1]}'`,
      )
      assert.deepEqual(
        await run('[0,1,2].map(i=>themeTest.chart(i).getOption().series[0].color.toLowerCase())'),
        colors,
      )
      const labels = () => {
        const ctx = document.createElement('canvas').getContext('2d')
        const luminance = () => {
          const [r, g, b] = Array.from(ctx.getImageData(0, 0, 1, 1).data, (byte) => {
            const c = byte / 255
            return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
          })
          return 0.2126 * r + 0.7152 * g + 0.0722 * b
        }
        return [...document.querySelectorAll('.charts-card-grid > div > div:first-child')].map(
          (el) => {
            // Composite translucent cards over black for the darkest possible light surface.
            ctx.fillStyle = 'black'
            ctx.fillRect(0, 0, 1, 1)
            for (const surface of [el.closest('.charts-card'), el.parentElement]) {
              ctx.fillStyle = getComputedStyle(surface).backgroundColor
              ctx.fillRect(0, 0, 1, 1)
            }
            const bg = luminance()
            ctx.fillStyle = getComputedStyle(el).color
            ctx.fillRect(0, 0, 1, 1)
            return { color: ctx.fillStyle, contrast: (bg + 0.05) / (luminance() + 0.05) }
          },
        )
      }
      const result = await run(`(${labels})()`)
      assert.equal(result.length, 3)
      if (theme.endsWith('-light')) {
        console.log(theme, 'chart label contrast', result)
        assert.ok(result.every((label) => label.contrast >= 4.5))
      } else
        assert.deepEqual(
          result.map((label) => label.color),
          colors,
        )
    }
    await run("themeTest.set('default-theme','Later')")
    await until("document.documentElement.dataset.theme==='Later'")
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
