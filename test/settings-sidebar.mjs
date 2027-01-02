import assert from 'node:assert/strict'
import { waitFor } from './lib/cdp.mjs'
import { startHarness } from './lib/harness.mjs'

const h = await startHarness({ groups: 2, nodes: 3, connections: 2, appUrl: process.env.APP_URL })
try {
  const page = await h.openProxiesPage({
    viewport: { width: 1440, height: 900, mobile: false },
    settings: {
      'config/appearance-mode': 'light',
      'config/is-sidebar-collapsed': 'false',
      'config/auto-connection-check': 'false',
      'config/auto-ip-check': 'false',
    },
  })
  const run = page.evaluate
  const until = async (expr) =>
    assert.notEqual(await waitFor(() => run(expr), { timeout: 9000 }), null, expr)
  const key = async (key, code, n) => {
    for (const type of ['keyDown', 'keyUp'])
      await page.call('Input.dispatchKeyEvent', {
        type,
        key,
        code,
        windowsVirtualKeyCode: n,
        text: type === 'keyDown' && key === 'Enter' ? '\r' : undefined,
      })
  }
  const hit = async (selector) => {
    const pos = await run(
      `(()=>{const e=document.querySelector('${selector}'),b=e.getBoundingClientRect(),x=b.x+b.width/2,y=b.y+b.height/2;return e.contains(document.elementFromPoint(x,y))?[x,y]:null})()`,
    )
    assert.ok(pos, selector)
    await page.click(...pos)
  }
  const settled = "!document.querySelector('.page-leave-active,.page-enter-active')"
  const main = "!!document.querySelector('.sidebar [data-nav-key=settings]')"
  const settings = "!!document.querySelector('aside.sidebar [aria-current=page]')"
  const inspect = async (collapsed) => {
    const theme = await run('document.documentElement.dataset.theme')
    const floating = /^(carbon|glacier)-/.test(theme)
    await until("!document.querySelector('.sidebar').getAnimations().length")
    if (floating)
      assert.deepEqual(
        await run(`(()=>{
      const el=document.querySelector('.sidebar'),b=el.getBoundingClientRect()
      return [b.left,b.top,innerHeight-b.bottom,getComputedStyle(el).borderRadius]
    })()`),
        [12, 12, 12, theme.startsWith('carbon') ? '22px' : '28px'],
      )
    const result = await run(`(()=>{
    const sidebar=document.querySelector('.sidebar'),item=sidebar.querySelector('.nav-item[aria-current=page]'),icon=item.querySelector('svg'),style=getComputedStyle(item)
    const others=[...sidebar.querySelectorAll('.nav-item:not([aria-current=page])')]
    return [document.querySelectorAll('.sidebar').length,document.querySelectorAll('.sidebar nav').length,sidebar.offsetWidth,getComputedStyle(sidebar).borderRightWidth,item.offsetWidth,item.offsetHeight,parseFloat(getComputedStyle(icon).width),style.fontSize,style.fontWeight,style.columnGap,style.paddingLeft,others.every(e=>getComputedStyle(e).fontWeight==='500'&&e.scrollWidth<=e.clientWidth && (!e.querySelector('span')||e.querySelector('span').scrollWidth<=e.querySelector('span').clientWidth))]
   })()`)
    if (collapsed)
      assert.deepEqual(result.slice(0, 7), [1, 1, floating ? 76 : 72, '0px', 40, 40, 18])
    else
      assert.deepEqual(result, [
        1,
        1,
        floating ? 264 : 256,
        '0px',
        216,
        42,
        24,
        '14px',
        '600',
        '24px',
        '12px',
        true,
      ])
  }
  await run(`{
 const frame=document.createElement('iframe');frame.hidden=true;document.body.append(frame);window.store=frame.contentWindow.localStorage
 location.hash='#/logs?from=sidebar'
 }`)
  await until("!!document.querySelector('[data-nav-key=logs][aria-current=page]') && " + settled)
  const themes = ['light', 'dark', 'glacier-light', 'glacier-dark', 'carbon-light', 'carbon-dark']
  for (const theme of themes) {
    for (const lang of ['zh-CN', 'zh-TW', 'en-US', 'ru-RU']) {
      await run(
        `store.setItem('config/default-theme','${theme}');store.setItem('config/language','${lang}')`,
      )
      await until(
        `document.documentElement.dataset.theme==='${theme}' && document.documentElement.lang==='${lang}'`,
      )
      await inspect(false)
      await hit('[data-nav-key=settings]')
      await until(settings + ' && ' + settled)
      await inspect(false)
      await hit('[data-nav-key=generalSettings]')
      await until("location.hash.includes('section=generalSettings')")
      await hit('[data-nav-key=generalSettings]')
      await hit('aside h1 button')
      await until(main + " && location.hash==='#/logs?from=sidebar' && " + settled)
    }
    console.log(theme, 'four languages PASS')
  }
  await key('b', 'KeyB', 66)
  await until("document.querySelector('.sidebar').offsetWidth===76")
  await inspect(true)
  await run("document.querySelector('[data-nav-key=settings]').focus()")
  await key('Enter', 'Enter', 13)
  await until(settings + ' && ' + settled)
  await inspect(false)
  await until("document.activeElement.matches('aside h1 button')")
  await key('b', 'KeyB', 66)
  assert.equal(await run("store.getItem('config/is-sidebar-collapsed')"), 'true')
  await key('Enter', 'Enter', 13)
  await until(main + " && document.activeElement.matches('[data-nav-key=settings]') && " + settled)
  await inspect(true)
  await run('history.forward()')
  await until(settings + " && location.hash.includes('section=backendSettings') && " + settled)
  for (const width of [1024, 850, 320, 1440]) {
    await page.call('Emulation.setDeviceMetricsOverride', {
      width,
      height: 800,
      deviceScaleFactor: 1,
      mobile: width === 320,
    })
    await run(`document.documentElement.style.fontSize='${width === 320 ? 125 : 100}%'`)
    await until(
      width === 320
        ? "!!document.querySelector('.tab-bar') && !document.querySelector('.sidebar')"
        : width === 850
          ? main + " && !!document.querySelector('.settings-heading')"
          : settings,
    )
    if (width === 320)
      assert.ok(
        await run(
          "document.querySelectorAll('.tab-bar').length===1 && document.querySelectorAll('.settings-heading').length===1 && !document.querySelector('aside')",
        ),
      )
    assert.equal(
      await run(
        "document.documentElement.scrollWidth<=innerWidth && !!document.querySelector('[data-category-key=backendSettings]')?.getClientRects().length",
      ),
      true,
    )
  }
  await run(`store.setItem('config/custom-themes', JSON.stringify([
    {name:'Custom', 'color-scheme':'light', '--color-base-100':'#fafafa'}
  ]))`)
  const resize = (width, height = 800) =>
    page.call('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: false,
    })
  const checkLayout = async (wide) => {
    const expected = wide ? settings : main + " && !!document.querySelector('.settings-heading')"
    await until(expected)
    assert.ok(
      await run(`(async()=>{
      for(let frame=0;frame<5;frame++){
        await new Promise(requestAnimationFrame)
        if (!(${expected}) || document.querySelectorAll('.sidebar').length!==1) return false
      }
      return true
    })()`),
    )
  }
  for (const collapsed of [false, true]) {
    await run(`store.setItem('config/is-sidebar-collapsed','${collapsed}')`)
    const normal = collapsed ? 972 : 1156
    const floating = collapsed ? 988 : 1176
    for (const name of ['light', 'carbon-light', 'Custom', 'glacier-dark']) {
      await resize(normal)
      await run(`store.setItem('config/default-theme','${name}')`)
      await until(`document.documentElement.dataset.theme==='${name}'`)
      const min = name === 'light' || name === 'Custom' ? normal : floating
      await checkLayout(min === normal)
      await resize(min - 1)
      await checkLayout(false)
      await resize(min)
      await checkLayout(true)
      assert.equal(await run("store.getItem('config/is-sidebar-collapsed')"), String(collapsed))
    }
    await page.call('Emulation.setTouchEmulationEnabled', { enabled: true })
    await resize(normal - 1, 430)
    await checkLayout(false)
    assert.equal(await run("document.querySelector('#desktop-sidebar').offsetWidth"), normal - 900)
    await resize(normal, 430)
    await checkLayout(true)
    await resize(normal, 513)
    await checkLayout(false)
    await resize(normal, 512)
    await checkLayout(true)
    await page.call('Emulation.setTouchEmulationEnabled', { enabled: false })
    await checkLayout(false)
  }
  await resize(1440)
  console.log('Sidebar breakpoints, theme switches and saved preference PASS')
  await hit('aside h1 button')
  await until(main + " && location.hash==='#/logs?from=sidebar' && " + settled)
  await inspect(true)
  console.log('keyboard, preference, history and resize PASS')
  const origin = await run('performance.timeOrigin')
  await run(
    "history.replaceState(null,'','#/settings?section=generalSettings&setting=generalSettings.zashboardSettings.language')",
  )
  await page.reload()
  await until(
    `performance.timeOrigin!==${origin} && ${settings} && document.activeElement.id.endsWith('.language')`,
  )
  await hit('aside h1 button')
  await until(main + " && location.hash==='#/proxies' && " + settled)
  console.log('direct settings link and fallback PASS')
} finally {
  await h.close()
}
