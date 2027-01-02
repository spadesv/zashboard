import assert from 'node:assert/strict'
import { sleep, waitFor } from './lib/cdp.mjs'
import { startHarness } from './lib/harness.mjs'
import { serveDirectory } from './lib/static-server.mjs'
import { createMockServer } from './mock-server.mjs'

const app = process.argv[2] ? await serveDirectory(process.argv[2]) : null
const h = await startHarness({ groups: 2, nodes: 25, connections: 2, appUrl: app?.url })
const b = await createMockServer({ groups: 3, nodes: 25, connections: 2 })
try {
  const page = await h.openProxiesPage({ settings: { 'config/language': 'en-US' } })
  const run = (expr) => page.evaluate(expr)
  const until = async (expr) =>
    assert.notEqual(await waitFor(() => run(expr), { timeout: 6000 }), null, expr)
  await h.setMockControl({ latencyDelayMs: 750, reloadError: '<b data-audit>plain text</b>' })
  await run(
    `(()=>{let [a]=JSON.parse(localStorage['setup/api-list']);localStorage['setup/api-list']=JSON.stringify([a,{...a,port:'${b.port}',uuid:'b',label:'other'}])})()`,
  )
  await page.call('Page.addScriptToEvaluateOnNewDocument', {
    source: `
  if (window.top === window) {
  localStorage['config/auto-upgrade-core']='true'
  localStorage.removeItem('cache/https://api.github.com/repos/MetaCubeX/mihomo/releases/latest')
  const originalFetch = window.fetch
  window.fetch = (url,...args) => String(url).startsWith('https://api.github.com/')
    ? Promise.resolve(Response.json({tag_name:'v1.20.0', assets:[{name:'mihomo-v1.20.0'}]}))
    : originalFetch(url,...args)
  window.streams=[]
  window.WebSocket=class extends WebSocket{
   constructor(...args){super(...args);streams.push(this)}
  }
  window.errors=[]
  addEventListener('unhandledrejection',e=>errors.push(String(e.reason)))
  }
  `,
  })
  await page.reload()
  await page.waitForCards(1, 6000)
  const live = 'streams.filter(s=>s.readyState===1)'
  await until(live + '.length===4')
  await sleep(1600)
  const initial = h.mock.counters.versions
  h.mock.disconnectStreams()
  await until('streams.length>=8 && ' + live + '.length===4')
  await until('streams.slice(0,4).every(s=>s.readyState===3)')
  assert.notEqual(await waitFor(() => h.mock.counters.versions > initial, { timeout: 5000 }), null)
  assert.deepEqual(await run(live + '.map(s=>new URL(s.url).pathname).sort()'), [
    '/connections',
    '/logs',
    '/memory',
    '/traffic',
  ])
  const change = async (id, modalOpen = false) => {
    const previous = await run("localStorage['setup/active-uuid']")
    for (const type of ['keyDown', 'keyUp'])
      await page.call('Input.dispatchKeyEvent', { type, key: 'n', code: 'KeyN' })
    if (modalOpen) {
      // Shortcuts are suppressed inside a dialog; a different tab may still change the backend.
      await sleep(200)
      assert.equal(await run("localStorage['setup/active-uuid']"), previous)
      await run(`(() => {
        const frame = document.createElement('iframe')
        document.body.appendChild(frame)
        frame.contentWindow.localStorage.setItem('setup/active-uuid', ${JSON.stringify(id)})
        frame.remove()
      })()`)
    }
    await until(`localStorage['setup/active-uuid']==='${id}'`)
  }
  const bolt = `document.querySelector('button.btn-circle path[d^="m3.75 13.5"]')`
  await until(bolt + '!=null')
  await run(bolt + '.closest("button").click()')
  assert.notEqual(await waitFor(() => h.mock.counters.tests >= 4), null)
  await change('b')
  await sleep(1800)
  console.log('batch', h.mock.counters, b.counters)
  await change('perf')
  await run("location.hash='#/settings?section=backendSettings'")
  const button = (label) => `document.querySelector('button[aria-label="${label}"]')`
  await until(button('Reload configuration') + '!=null')
  const reloadButton = button('Reload configuration')
  const reloadConfirm =
    "[...document.querySelectorAll('.modal-open .confirm-actions button')].find(b=>b.innerText.trim()==='Reload')"
  const reloadCancel =
    "[...document.querySelectorAll('.modal-open .confirm-actions button')].find(b=>b.innerText.trim()==='Cancel')"
  await run(reloadButton + '.click()')
  await until(reloadConfirm + '!=null')
  assert.equal(h.mock.counters.reloads, 0)
  await run(reloadCancel + '.click()')
  await until("!document.querySelector('.modal-open')")
  assert.equal(h.mock.counters.reloads, 0)
  await run(reloadButton + '.click()')
  await until(reloadConfirm + '!=null')
  await run(reloadConfirm + '.click()')
  await until("document.body.innerText.includes('plain text')")
  assert.equal(h.mock.counters.reloads, 1)
  const literal = await run("document.body.textContent.includes('<b data-audit>plain text</b>')")
  const parsed = await run("!!document.querySelector('.app-toast [data-audit]')")
  await run(button('Restart core') + '.click()')
  const confirm = `[...document.querySelectorAll('button')].find(b=>b.innerText.trim()==='Confirm')`
  await until(confirm + '!=null')
  await change('b', true)
  await sleep(400)
  await run(confirm + '?.click()')
  await sleep(700)
  console.log({ parsed, A: h.mock.counters, B: b.counters })
  assert.equal(b.counters.restarts + h.mock.counters.restarts, 0)
  assert.equal(b.counters.tests, 0)
  assert.equal(parsed, false)
  assert.ok(literal)
  const upgrade = button('Upgrade core')
  const textButton = (text) =>
    `[...document.querySelectorAll('button')].find(b=>b.innerText.trim()===${JSON.stringify(text)})`
  await until(upgrade + '?.disabled')
  assert.equal(await run(upgrade + ".querySelector('.upgrade-available-indicator')!=null"), false)
  await run(upgrade + '.click()')
  assert.equal(await run(textButton('Stable (Release)') + '!=null'), false)
  assert.equal(b.counters.upgrades + h.mock.counters.upgrades, 0)

  // Grant permission only on the first profile, leaving the second on its old defaults.
  await change('perf')
  await until(upgrade + '?.disabled')
  const checkAppearance = async (locked) => {
    const actual = await run(`(b => {
      const expected = document.createElement('span')
      expected.style.color = 'var(--color-error)'
      expected.style.backgroundColor = b.disabled
        ? 'color-mix(in oklab, var(--color-error) 10%, transparent)'
        : 'transparent'
      b.appendChild(expected)
      const style = getComputedStyle(b)
      const target = b.disabled ? getComputedStyle(expected) : getComputedStyle(document.querySelector('button[aria-label="Restart core"]'))
      const colors = style.color === target.color && style.backgroundColor === target.backgroundColor
      expected.remove()
      return [b.disabled, colors, b.offsetWidth, b.offsetHeight, b.querySelector('svg').getBoundingClientRect().width]
    })(${upgrade})`)
    assert.deepEqual(actual, [locked, true, 44, 32, 16])
  }
  await checkAppearance(true)
  const lock = await run(upgrade + ".querySelector('path').getAttribute('d')")
  await run("document.querySelector('button.btn.w-full.justify-between').click()")
  await until(textButton('Manage backends') + '!=null')
  await run(textButton('Manage backends') + '.click()')
  await until(button('Edit backend') + '!=null')
  await run(button('Edit backend') + '.click()')
  const permission = `[...document.querySelectorAll('label')].find(l=>l.innerText.includes('Lock core upgrades'))?.querySelector('input')`
  await until(permission + '!=null')
  assert.equal(await run(permission + '.checked'), true)
  await run(permission + '.click()')
  assert.equal(await run(permission + '.checked'), false)
  await until(textButton('Save') + '?.disabled===false')
  await run(textButton('Save') + '.click()')
  await until(upgrade + '?.disabled===false')
  assert.notEqual(await waitFor(() => h.mock.counters.upgrades === 1, { timeout: 5000 }), null)
  assert.notEqual(await run(upgrade + ".querySelector('path').getAttribute('d')"), lock)
  await checkAppearance(false)
  await run(
    `document.querySelector('.modal-open:not([inert]) .dialog-heading button[aria-label="Close"]').click()`,
  )
  await until("!document.querySelector('.modal-open')")
  const automatic = `document.querySelector('[data-setting-key$=".autoUpgradeCore"] input')`
  await until(automatic + '?.checked')
  await run(automatic + '.click()')
  await until("localStorage['config/auto-upgrade-core']==='false'")
  await run(upgrade + '.focus()')
  await run(upgrade + '.click()')
  const confirmUpgrade = textButton('Confirm upgrade')
  const stable = textButton('Stable (Release)')
  await until(stable + '!=null')
  await run(stable + '.click()')
  await until(confirmUpgrade + '!=null')
  await change('b', true)
  await until(upgrade + '?.disabled')
  await run(confirmUpgrade + '?.click()')
  await until(stable + '==null')
  assert.ok(await run(upgrade + ' !== document.activeElement'))
  await change('perf')
  await until(upgrade + '?.disabled===false')
  await until(upgrade + ".querySelector('.upgrade-available-indicator')!=null")
  assert.ok(
    await run(
      `(b=>{const r=b.getBoundingClientRect(),d=b.querySelector('.upgrade-available-indicator').getBoundingClientRect();return d.left>=r.left && d.right<=r.right && d.top>=r.top && d.bottom<=r.bottom})(${upgrade})`,
    ),
  )
  const indicator = upgrade + ".querySelector('.upgrade-available-indicator')"
  const pulse = await run(`(d => {
    const b = d.parentElement.getBoundingClientRect(), r = d.getBoundingClientRect()
    const style = getComputedStyle(d, '::after')
    return [r.width, r.height, b.right-r.right, r.top-b.top, style.animationDuration, style.animationIterationCount]
  })(${indicator})`)
  assert.deepEqual(pulse, [6, 6, 6, 6, '1.2s', 'infinite'])
  const scaled = await run(`(d => {
    const root = document.documentElement, old = root.style.fontSize
    root.style.fontSize = '125%'
    const b = d.parentElement.getBoundingClientRect(), r = d.getBoundingClientRect()
    root.style.fontSize = old
    return [r.width, r.height, b.right-r.right, r.top-b.top]
  })(${indicator})`)
  assert.deepEqual(scaled, [6, 6, 7.5, 7.5])
  await page.call('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
  })
  assert.deepEqual(
    await run(`(d => [d.offsetWidth, getComputedStyle(d,'::after').content])(${indicator})`),
    [6, 'none'],
  )
  await page.call('Emulation.setEmulatedMedia', { features: [] })
  assert.equal(await run(automatic + '.checked'), false)
  assert.equal(h.mock.counters.upgrades, 1)
  assert.equal(b.counters.upgrades, 0)
  console.log('Core upgrades', {
    authorized: h.mock.counters.upgrades,
    locked: b.counters.upgrades,
  })

  // DOM clicks bypass hit testing when another dialog covers the target.
  const clickCenter = async (target) => {
    await until(`${target} && !document.querySelector('.modal-enter-active,.modal-leave-active')`)
    const { x, y, hit } = await run(`(el => {
      const rect = el.getBoundingClientRect()
      const x = rect.x + rect.width / 2
      const y = rect.y + rect.height / 2
      return { x, y, hit: el.contains(document.elementFromPoint(x, y)) }
    })(${target})`)
    assert.ok(hit, `Covered button: ${target}`)
    await page.click(x, y)
  }
  const press = async (key) => {
    const windowsVirtualKeyCode = { Tab: 9, Enter: 13, Escape: 27 }[key]
    for (const type of ['keyDown', 'keyUp'])
      await page.call('Input.dispatchKeyEvent', { type, key, code: key, windowsVirtualKeyCode })
  }
  const layer = (target) => `Number(getComputedStyle(${target}.closest('.modal')).zIndex)`
  const openConfirmation = async () => {
    await clickCenter(stable)
    await until(
      `${confirmUpgrade} && ${confirmUpgrade}.closest('.modal-box') === document.activeElement`,
    )
    assert.ok(
      await run(`${layer(confirmUpgrade)} > ${layer(stable)}`),
      'Confirmation must be above the picker',
    )
  }
  // Cancellation returns focus to the exact channel button that opened the confirmation.
  const parentFocused = `${stable} === document.activeElement`
  const closed = "!document.querySelector('.modal-open')"
  await run(upgrade + ".scrollIntoView({block:'center'})")
  await clickCenter(upgrade)
  await until(stable + '!=null')
  // The outer dialog fades in before the nested backdrop handoff.
  await until("!!document.querySelector('.modal-enter-active .modal-box')")
  await until("!document.querySelector('.modal-enter-active')")
  // The backdrop must stay opaque while ownership moves between dialogs.
  await run(`window.backdropFrames = []
    requestAnimationFrame(function sample() {
      const shades = [...document.querySelectorAll('.modal-open .modal-backdrop')]
        .map(el => getComputedStyle(el)).filter(style => style.backgroundColor === 'rgba(0, 0, 0, 0.3)')
      backdropFrames.push(shades.length === 1 && shades[0].opacity === '1' &&
        shades[0].backdropFilter === 'none' && getComputedStyle(document.querySelector('.home-page')).filter === 'blur(8px)')
      window.backdropFrame = requestAnimationFrame(sample)
    })`)
  await openConfirmation()
  await clickCenter(textButton('Cancel'))
  await until(parentFocused)
  const frames = await run('cancelAnimationFrame(backdropFrame); backdropFrames')
  assert.ok(frames.length && frames.every(Boolean), 'Nested backdrop flickered')
  await openConfirmation()
  for (let i = 0; i < 4; i++) await press('Tab')
  assert.ok(await run(`${confirmUpgrade}.closest('.modal-box').contains(document.activeElement)`))
  await press('Escape')
  await until(parentFocused)
  await press('Escape')
  await until(closed + ' && document.activeElement === ' + upgrade)
  assert.equal(h.mock.counters.upgrades, 1)

  const config = button('Update configuration')
  const configFocused = "document.activeElement === document.querySelector('.modal-box')"
  await clickCenter(config)
  await until(configFocused)
  await press('Escape')
  await until(closed + ' && document.activeElement === ' + config)

  // Reopen during leave without moving focus back to the trigger first.
  await clickCenter(config)
  await until(configFocused)
  await press('Escape')
  await until("!!document.querySelector('.modal-leave-active')")
  await run(config + '.click()')
  await until(configFocused)
  await sleep(400)
  assert.ok(await run(configFocused))
  await press('Escape')
  await until(closed + ' && document.activeElement === ' + config)

  // Reopen in the same microtask as the leave hook, before the browser
  // necessarily blurs the departing inert box. The original opener must survive.
  await clickCenter(config)
  await until(configFocused)
  await run(`(async () => {
    document.activeElement.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'Escape', code: 'Escape', bubbles: true, cancelable: true
    }))
    for (let i = 0; i < 50 && !document.querySelector('.modal-leave-active'); i++)
      await Promise.resolve()
    if (!document.querySelector('.modal-leave-active')) throw new Error('Expected active leave')
    ${config}.click()
  })()`)
  await until(configFocused)
  await sleep(400)
  assert.ok(await run(configFocused))
  await press('Escape')
  await until(closed + ' && document.activeElement === ' + config)

  for (const method of ['mouse', 'keyboard']) {
    await clickCenter(upgrade)
    await openConfirmation()
    if (method === 'mouse') await clickCenter(confirmUpgrade)
    else await press('Enter')
    await until(closed)
    assert.equal(h.mock.counters.upgrades, method === 'mouse' ? 2 : 3)
    assert.equal(b.counters.upgrades, 0)
  }
  console.log('Nested upgrade dialogs passed mouse and keyboard checks.')
  assert.deepEqual(await run('errors'), [])
} finally {
  await h.close()
  await b.close()
  await app?.close()
}
