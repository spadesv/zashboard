import assert from 'node:assert/strict'
import { waitFor } from './lib/cdp.mjs'
import { startHarness } from './lib/harness.mjs'

const h = await startHarness({ groups: 2, nodes: 4, connections: 2 })
const key = 'config/appearance-mode'
const legacy = 'config/auto-theme'
const themes = ['light', 'dark', 'carbon-light', 'carbon-dark', 'glacier-light', 'glacier-dark']
const mode = (m) => `document.querySelector('.appearance-mode-control [data-mode="${m}"]')`
const checked = (m) => `${mode(m)}?.getAttribute('aria-checked')==='true'`
try {
  const p = await h.openProxiesPage({
    viewport: { width: 390, height: 844, mobile: true },
    settings: {
      'config/language': 'zh-CN',
      'config/split-overview-page': 'true',
      'config/is-sidebar-collapsed': 'false',
      'config/default-theme': 'carbon-light',
      'config/dark-theme': 'carbon-dark',
      [legacy]: 'false',
      'config/overview-card-order': JSON.stringify([
        { card: 'ChartsCard', visible: true },
        { card: 'NetworkCard', visible: false },
        { card: 'EarthGlobeCard', visible: false },
        { card: 'TopologyCharts', visible: false },
        { card: 'ProviderTrafficOverview', visible: false },
        { card: 'ConnectionHistory', visible: false },
        { card: 'RuleHitCountCard', visible: false },
      ]),
      'config/auto-ip-check': 'false',
      'config/auto-connection-check': 'false',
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
      ]),
    },
  })
  const run = p.evaluate
  const until = async (expression) =>
    assert.notEqual(await waitFor(() => run(expression), { timeout: 10000 }), null, expression)
  const media = (scheme, reduced = 'no-preference') =>
    p.call('Emulation.setEmulatedMedia', {
      features: [
        { name: 'prefers-color-scheme', value: scheme },
        { name: 'prefers-reduced-motion', value: reduced },
      ],
    })
  const theme = (name) => until(`document.documentElement.dataset.theme===${JSON.stringify(name)}`)
  const click = async (name, expected) => {
    await until(
      `(()=>{const el=${mode(name)};if(!el)return false;const r=el.getBoundingClientRect();return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))&&!document.querySelector('[data-outgoing-bar],.page-enter-active,.page-leave-active')})()`,
    )
    await until(
      `(async()=>{const el=${mode(name)};const a=el.getBoundingClientRect();await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);const b=el.getBoundingClientRect();return Math.abs(a.x-b.x)<0.1&&Math.abs(a.y-b.y)<0.1&&el.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2))})()`,
    )
    const rect = await run(
      `(()=>{const r=${mode(name)}.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`,
    )
    await p.click(...rect)
    await until(checked(name))
    await theme(expected)
    await until(`localStorage.getItem('${key}')==='${name}'`)
  }
  const crossTab = async (entries) =>
    run(
      `(()=>{const frame=document.createElement('iframe');frame.hidden=true;document.body.append(frame);for(const [key,value] of Object.entries(${JSON.stringify(entries)})){if(value===null)frame.contentWindow.localStorage.removeItem(key);else frame.contentWindow.localStorage.setItem(key,value)}frame.remove()})()`,
    )
  await media('dark')
  await run("location.hash='#/overview'")
  await until(checked('light'))
  await theme('carbon-light')
  assert.equal(await run(`localStorage.getItem('${legacy}')`), null)
  await click('dark', 'carbon-dark')
  await media('light')
  await theme('carbon-dark')
  await click('auto', 'carbon-light')
  await media('dark')
  await theme('carbon-dark')
  await click('light', 'carbon-light')
  await crossTab({ [key]: 'dark' })
  await until(checked('dark'))
  await theme('carbon-dark')
  await crossTab({ [key]: 'auto' })
  await until(checked('auto'))
  await theme('carbon-dark')
  await media('light')
  await theme('carbon-light')
  await crossTab({
    'config/custom-themes': JSON.stringify([
      { name: 'Custom mode test', '--color-base-100': '#112233', 'color-scheme': 'dark' },
    ]),
    'config/dark-theme': 'Custom mode test',
    [key]: 'dark',
  })
  await until(checked('dark'))
  await theme('Custom mode test')
  await until(
    "getComputedStyle(document.querySelector('#app-content')).backgroundColor==='rgb(17, 34, 51)'",
  )
  await crossTab({
    'config/custom-themes': '[]',
    'config/dark-theme': 'carbon-dark',
    [key]: 'auto',
  })
  await until(checked('auto'))
  await theme('carbon-light')
  console.log('legacy migration, manual/system modes, custom theme and cross-tab storage PASS')

  // Observe the first built-in theme assignment, before the application mounts.
  const { identifier } = await p.call('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.firstTheme=null;new MutationObserver(records=>{for(const record of records){if(record.target===document.documentElement&&record.attributeName==='data-theme'&&window.firstTheme===null)window.firstTheme=document.documentElement.dataset.theme}}).observe(document,{subtree:true,attributes:true,attributeFilter:['data-theme']})`,
  })
  for (const [newMode, oldMode, def, dark, system, expected, selected] of [
    ['dark', 'false', 'carbon-light', 'glacier-dark', 'light', 'glacier-dark', 'dark'],
    ['invalid', 'false', 'carbon-dark', 'glacier-dark', 'dark', 'carbon-dark', 'light'],
    [null, 'true', 'carbon-light', 'glacier-dark', 'dark', 'glacier-dark', 'auto'],
    [null, 'false', 'glacier-dark', 'carbon-dark', 'dark', 'glacier-dark', 'light'],
    ['light', null, 'carbon-light', 'glacier-dark', 'dark', 'carbon-light', 'light'],
  ]) {
    await media(system)
    await crossTab({
      [key]: newMode,
      [legacy]: oldMode,
      'config/default-theme': def,
      'config/dark-theme': dark,
    })
    await p.reload()
    await until(checked(selected))
    await theme(expected)
    assert.equal(await run('window.firstTheme'), expected)
    assert.equal(await run(`localStorage.getItem('${legacy}')`), null)
  }
  await p.call('Page.removeScriptToEvaluateOnNewDocument', { identifier })
  console.log('five first-paint / legacy and explicit-mode cases PASS')

  // Every theme retains the approved dimensions and keeps the identity readable.
  for (const [width, height, mobile, scale] of [
    [320, 640, true, 1.25],
    [390, 844, true, 1],
    [430, 932, true, 1],
    [844, 390, true, 1],
    [1024, 768, false, 1],
    [1440, 900, false, 1.25],
    [1440, 900, false, 1],
    [3840, 2160, false, 1],
  ]) {
    await p.call('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: 1,
      mobile,
    })
    await p.call('Emulation.setTouchEmulationEnabled', { enabled: mobile })
    await run(`document.documentElement.style.fontSize='${scale * 100}%'`)
    await until(
      "document.querySelector('.appearance-mode-control').classList.contains('appearance-mode-touch')===matchMedia('(width < 48rem), (pointer: coarse) and (orientation: landscape) and (height <= 32rem)').matches",
    )
    for (const name of themes) {
      const selected = name.endsWith('dark') ? 'dark' : 'light'
      await crossTab({
        [key]: selected,
        [selected === 'dark' ? 'config/dark-theme' : 'config/default-theme']: name,
      })
      await theme(name)
      await until(checked(selected))
      const result = await run(`(()=>{
        const bar=document.querySelector('.overview-heading'),identity=bar.querySelector('.overview-heading-identity'),control=bar.querySelector('.appearance-mode-control');
        const b=bar.getBoundingClientRect(),i=identity.getBoundingClientRect(),c=control.getBoundingClientRect(),n=identity.querySelector('.overview-heading-name'),v=identity.querySelector('.overview-heading-version'),selected=control.querySelector('[aria-checked=true]'),icon=selected.querySelector('svg');
        return { small:control.classList.contains('appearance-mode-touch'), width:c.width,height:c.height,bar:b.height,icon:icon.getBoundingClientRect().width,
          radius:getComputedStyle(control).borderRadius, safe:i.right<=c.left+0.5&&c.right<=b.right+0.5&&c.left>=b.left,
          identity:n.scrollWidth<=n.clientWidth+1&&v.querySelector('span').scrollWidth<=v.querySelector('span').clientWidth+1,
          versionIcon:v.querySelector('svg').getBoundingClientRect().width,
          versionText:v.textContent.trim(), versionIdentity:v.getAttribute('aria-label'),
          inset:[b.left-bar.parentElement.parentElement.getBoundingClientRect().left,b.top,b.right-c.right],
          segments:[...control.querySelectorAll('button')].every(button=>{
            const r=button.getBoundingClientRect()
            return r.width===32&&r.height===26&&(!control.classList.contains('appearance-mode-touch')||
              [r.top-8,r.bottom+8].every(y=>button.contains(document.elementFromPoint(r.x+16,y))))
          }),
          hit:[...control.querySelectorAll('button')].every(button=>{const r=button.getBoundingClientRect();return button.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))}),
          checked:control.querySelectorAll('[aria-checked=true]').length,
          transition:getComputedStyle(control,'::before').transitionDuration}
      })()`)
      const floating = !result.small && /^(carbon|glacier)-/.test(name)
      if (floating) {
        await until("!document.querySelector('.sidebar').getAnimations().length")
        assert.deepEqual(
          await run(`(()=>{
          const rect=s=>document.querySelector(s).getBoundingClientRect()
          const item=rect('.sidebar .nav-item'),bar=rect('.overview-heading')
          return [item.y+item.height/2,bar.y+bar.height/2,bar.left]
        })()`),
          [43, 43, 288],
        )
      }
      assert.deepEqual(
        result,
        {
          small: result.small,
          width: 100,
          height: 30,
          bar: result.small ? 56 : floating ? 62 : 60,
          icon: 15,
          radius: name.startsWith('glacier') ? '999px' : '11px',
          safe: true,
          identity: true,
          versionIcon: width < 380 ? 14 : 16,
          versionText: 'v1.19.0',
          versionIdentity: 'Mihomo v1.19.0',
          inset: [12, floating ? 12 : 8, 12],
          segments: true,
          hit: true,
          checked: 1,
          transition: '0.25s',
        },
        `${width}/${scale} ${name}`,
      )
      if (
        process.env.APPEARANCE_SCREENSHOTS &&
        [320, 390, 1440].includes(width) &&
        ['glacier-light', 'carbon-dark'].includes(name)
      ) {
        await until(
          `(()=>{const el=document.querySelector('.appearance-mode-control'),active=el.querySelector('[aria-checked=true]'),transform=getComputedStyle(el,'::before').transform;return Math.abs(new DOMMatrixReadOnly(transform).m41-(active.offsetLeft-2))<.5})()`,
        )
        await p.screenshot(`${process.env.APPEARANCE_SCREENSHOTS}/${width}-${name}.png`)
      }
    }
    console.log(width, scale, 'six themes PASS')
  }
  await p.call('Emulation.setDeviceMetricsOverride', {
    width: 390,
    height: 844,
    deviceScaleFactor: 1,
    mobile: true,
  })
  await p.call('Emulation.setTouchEmulationEnabled', { enabled: true })
  await until(
    "document.querySelector('.appearance-mode-control').classList.contains('appearance-mode-touch')",
  )
  await crossTab({ 'config/default-theme': 'carbon-light', 'config/dark-theme': 'carbon-dark' })
  await until(
    `(async()=>{const el=${mode('light')};const a=el.getBoundingClientRect();await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);const b=el.getBoundingClientRect();return Math.abs(b.x-a.x)<.1&&el.contains(document.elementFromPoint(b.x+b.width/2,b.y-8))})()`,
  )
  const target = await run(
    `(()=>{const r=${mode('light')}.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y-8}})()`,
  )
  await p.call('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [target] })
  await p.call('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await until(checked('light'))
  await theme('carbon-light')
  console.log('44px touch target PASS')

  // A safe-area change need not resize the viewport.
  for (const top of [34, 0]) {
    await p.call('Emulation.setSafeAreaInsetsOverride', { insets: { top } })
    await until(`(()=>{
      const heading=document.querySelector('.overview-heading'), rect=heading.getBoundingClientRect()
      const cards=heading.parentElement.nextElementSibling
      return rect.top===${top + 8} && cards.getBoundingClientRect().top===rect.bottom
    })()`)
  }
  console.log('safe area and card clearance PASS')
  await p.call('Emulation.setDeviceMetricsOverride', {
    width: 1440,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false,
  })
  await p.call('Emulation.setTouchEmulationEnabled', { enabled: false })
  await media('light', 'reduce')
  await until(
    "getComputedStyle(document.querySelector('.appearance-mode-control'),'::before').transitionDuration==='0s'",
  )
  await crossTab({ 'config/split-overview-page': 'false' })
  await run("location.hash='#/settings?section=generalSettings'")
  await until("!!document.querySelector('[id$=autoSwitchTheme] .appearance-mode-control')")
  assert.equal(await run("document.querySelectorAll('.appearance-mode-control').length"), 1)
  assert.equal(await run("!!document.querySelector('[id$=darkTheme] [role=combobox]')"), true)
  await run(`document.querySelector('.appearance-mode-control [aria-checked=true]').focus()`)
  await p.call('Input.dispatchKeyEvent', {
    type: 'keyDown',
    key: 'End',
    code: 'End',
    windowsVirtualKeyCode: 35,
  })
  await until(checked('dark'))
  assert.equal(await run('document.activeElement.dataset.mode'), 'dark')
  await p.call('Input.dispatchKeyEvent', {
    type: 'keyDown',
    key: 'Home',
    code: 'Home',
    windowsVirtualKeyCode: 36,
  })
  await until(checked('auto'))
  for (const [lang, expected] of [
    ['en-US', ['Follow system', 'Use default theme', 'Use dark theme']],
    ['zh-CN', ['跟随系统', '使用默认主题', '使用深色主题']],
    ['zh-TW', ['跟隨系統', '使用預設主題', '使用深色主題']],
    ['ru-RU', ['Как в системе', 'Тема по умолчанию', 'Тёмная тема']],
  ]) {
    await crossTab({ 'config/language': lang })
    const labelExpr =
      "[...document.querySelectorAll('.appearance-mode-control [role=radio]')].map(e=>e.getAttribute('aria-label'))"
    await until(`JSON.stringify(${labelExpr})===${JSON.stringify(JSON.stringify(expected))}`)
    assert.deepEqual(await run(labelExpr), expected)
    console.log(lang, expected)
  }
  await crossTab({ 'config/split-overview-page': 'true' })
  await until("!document.querySelector('[id$=autoSwitchTheme]')")
  await p.close()
  console.log('fallback, keyboard, reduced motion and four locales PASS')
} finally {
  await h.close()
}
