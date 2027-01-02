import assert from 'node:assert/strict'
import { sleep, waitFor } from './lib/cdp.mjs'
import { startHarness } from './lib/harness.mjs'
const h = await startHarness({ groups: 4, nodes: 5, connections: 4 })
const out = process.env.SETTINGS_SCREEN_DIR
const wait = async (p, expr) =>
  assert.notEqual(await waitFor(() => p.evaluate(expr), { timeout: 12000 }), null, expr)
const search = async (p, selector, needle) => {
  await p.evaluate(
    `(()=>{const e=document.querySelector(${JSON.stringify(selector)});e.focus();e.value=${JSON.stringify(needle)};e.dispatchEvent(new Event('input',{bubbles:true}))})()`,
  )
  await wait(p, "!!document.querySelector('[role=option]')")
  await p.evaluate("document.querySelector('[role=option]').click()")
}
const visibleTarget = `(()=>{const params=new URLSearchParams(location.hash.split('?')[1]);const e=document.getElementById('setting-'+params.get('setting'));if(!e)return false;const r=e.getBoundingClientRect(),bar=document.querySelector('.mobile-topbar:has(.settings-heading)');const hit=document.elementFromPoint(r.x+8,r.y+8);return r.top>=(bar?.getBoundingClientRect().bottom??0)+8 && r.bottom<innerHeight-60 && !!hit && e.contains(hit)})()`
const targetPosition = `(()=>{const params=new URLSearchParams(location.hash.split('?')[1]);const e=document.getElementById('setting-'+params.get('setting'));const r=e?.getBoundingClientRect();return {target:r?[r.top,r.bottom]:null,bar:document.querySelector('.mobile-topbar:has(.settings-heading)')?.getBoundingClientRect().bottom}})()`
const checkReload = async (p, resize = false) => {
  const origin = await p.evaluate('performance.timeOrigin')
  await p.reload()
  await wait(
    p,
    `performance.timeOrigin !== ${origin} && document.activeElement?.id ===
    'setting-' + new URLSearchParams(location.hash.split('?')[1]).get('setting')`,
  )
  if (resize) {
    await p.call('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 1,
      mobile: true,
    })
  }
  const result = await p.evaluate(`(async () => {
    const frame = () => new Promise(requestAnimationFrame)
    await frame()
    await document.fonts.ready
    const start = await frame()
    const initial = ${targetPosition}
    const pane = document.activeElement.closest('.overflow-y-scroll')
    const scroll = pane?.scrollTop
    let frames = 0
    do {
      const pos = ${targetPosition}
      if (!${visibleTarget} || !pane || Math.abs(pos.target[0] - pos.bar - 16) > 4 ||
          pos.bar !== initial.bar || pos.target[0] !== initial.target[0] || pane.scrollTop !== scroll ||
          parseFloat(getComputedStyle(pane).paddingTop) !== pos.bar || document.fonts.status !== 'loaded')
        return { frames, initial, pos, scroll, current: pane?.scrollTop }
      frames++
    } while ((await frame()) - start < 500 || frames < 10)
    return true
  })()`)
  assert.equal(result, true)
}
const openSearch = async (p, inset) => {
  const toggle = "document.querySelector('.mobile-topbar button[aria-label=搜索设置]')"
  await wait(p, toggle + "?.getAttribute('aria-expanded') === 'false'")
  assert.equal(
    await p.evaluate("document.querySelector('.settings-search-row input')===null"),
    true,
  )
  await wait(p, "!document.querySelector('.slide-left-enter-active, .slide-right-enter-active')")
  await p.evaluate(toggle + '.click()')
  await wait(p, "!!document.querySelector('.settings-search-row input')")
  const bounds = await p.evaluate(`(() => {
    const r = document.querySelector('.settings-search-row label').getBoundingClientRect()
    return [r.left, innerWidth - r.right, r.height]
  })()`)
  assert.deepEqual(bounds, [inset, inset, 36])
}
try {
  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [430, 932],
  ]) {
    const p = await h.openProxiesPage({
      viewport: { width, height, mobile: true },
      settings: {
        'config/language': 'zh-CN',
        'config/auto-connection-check': 'false',
        'config/split-overview-page': 'true',
        'config/appearance-mode': 'light',
        'config/default-theme': width === 390 ? 'dark' : 'light',
      },
    })
    await p.call('Emulation.setTouchEmulationEnabled', { enabled: true })
    await p.evaluate("location.hash='#/settings'")
    await wait(p, "!!document.querySelector('.settings-heading-name')")
    await openSearch(p, 12)
    await sleep(600)
    const index = await p.evaluate(
      `(()=>{const row=document.querySelector('.settings-heading'),search=document.querySelector('.settings-search-row label'),bar=document.querySelector('.mobile-topbar:has(.settings-heading)'),card=document.querySelector('main .settings-grid');return {row:row.getBoundingClientRect().height,padding:getComputedStyle(row).paddingLeft,search:search.getBoundingClientRect().height,gap:card.getBoundingClientRect().top-bar.getBoundingClientRect().bottom,scrollPad:getComputedStyle(document.querySelector("main").parentElement).paddingTop,main:document.querySelector("main").getBoundingClientRect().top,barBottom:bar.getBoundingClientRect().bottom,duplicate:document.querySelector('main h1')!==null}})()`,
    )
    console.log(width, index)
    assert.equal(index.row, 56)
    assert.equal(index.padding, '12px')
    assert.equal(index.search, 36)
    assert.equal(index.duplicate, false)
    assert.equal(await p.evaluate("document.querySelectorAll('.tab-bar-item').length"), 6)
    assert.equal(index.gap, 16)
    if (out) await p.screenshot(`${out}/${width}-settings-index.png`)
    const footer = await p.evaluate(`(() => {
      const footer = document.querySelector('main footer')
      const pane = footer.closest('.overflow-y-scroll')
      pane.scrollTop = pane.scrollHeight
      const gap = document.querySelector('.tab-bar').getBoundingClientRect().top - footer.getBoundingClientRect().bottom
      const links = [...footer.querySelectorAll('a')].filter(a => {
        const r = a.getBoundingClientRect()
        return a.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
      })
      pane.scrollTop = 0
      return [gap, links.length]
    })()`)
    assert.ok(footer[0] >= 20 && footer[0] <= 24)
    assert.equal(footer[1], 4)
    await search(p, '.settings-search-row input', '字体')
    await wait(p, visibleTarget)
    await sleep(500)
    assert.equal(await p.evaluate(visibleTarget), true)
    console.log(width, 'index search', await p.evaluate(targetPosition))
    if (out) await p.screenshot(`${out}/${width}-settings-jump.png`)
    // Repeat the same search after scrolling away, then visit a different setting.
    await p.evaluate("document.querySelector('.overflow-y-scroll').scrollTop=0")
    await openSearch(p, 28)
    await sleep(600)
    const secondary = await p.evaluate(
      `(()=>{const bar=document.querySelector('.mobile-topbar:has(.settings-heading)'),header=document.querySelector('main header'),search=document.querySelector('.settings-search-row label');return {bar:bar.getBoundingClientRect().bottom,header:header.getBoundingClientRect().top,search:search.getBoundingClientRect().bottom}})()`,
    )
    assert(secondary.header >= secondary.bar)
    assert(secondary.search <= secondary.bar)
    if (out) await p.screenshot(`${out}/${width}-settings-secondary.png`)
    await search(p, '.settings-search-row input', '字体')
    await wait(p, visibleTarget)
    await sleep(1300)
    console.log(width, 'repeat search', await p.evaluate(targetPosition), secondary)
    assert.equal(await p.evaluate(visibleTarget), true)
    // Deep-link reload must also place the item below the fixed header.
    await checkReload(p)
    if (width === 390) {
      // Reflow a wrapped control while restoring the same deep link.
      await p.call('Emulation.setDeviceMetricsOverride', {
        width: 320,
        height,
        deviceScaleFactor: 1,
        mobile: true,
      })
      await checkReload(p, true)
    }
    console.log(width, 'reload', await p.evaluate(targetPosition))
    await p.evaluate("document.querySelector('.settings-heading button').click()")
    await wait(
      p,
      "!!document.querySelector('.settings-heading-name') && !!document.querySelector('main .settings-grid')",
    )
    if (width === 320) {
      const version = await p.evaluate("document.querySelector('footer a').title")
      await openSearch(p, 12)
      await search(p, '.settings-search-row input', '面板版本')
      await wait(p, visibleTarget)
      assert.equal(
        await p.evaluate(`document.querySelector('[id$=dashboardVersion] a').textContent.trim()`),
        version,
      )
      assert.equal(
        await p.evaluate("document.querySelector('[id$=dashboardVersion] a').href"),
        'https://github.com/spadesv/zashboard/releases',
      )
    }
    await p.close()
  }
  const p = await h.openProxiesPage({
    viewport: { width: 1440, height: 900, mobile: false },
    settings: {
      'config/language': 'zh-CN',
      'config/auto-connection-check': 'false',
      'config/appearance-mode': 'light',
      'config/is-sidebar-collapsed': 'false',
      'config/split-overview-page': 'false',
      'config/check-upgrade-core': 'false',
    },
  })
  const sidebar = '.sidebar input[role=combobox]'
  const results =
    "document.getElementById(document.querySelector('.sidebar input[role=combobox]').getAttribute('aria-controls'))"
  const enter = async (value) => {
    await p.evaluate(
      `(()=>{const input=document.querySelector('${sidebar}');input.focus();input.value='${value}';input.dispatchEvent(new Event('input',{bubbles:true}))})()`,
    )
    await wait(p, `!!${results} && !${results}.getAnimations().length`)
  }
  const key = async (name, code) => {
    for (const type of ['keyDown', 'keyUp'])
      await p.call('Input.dispatchKeyEvent', {
        type,
        key: name,
        code: name,
        windowsVirtualKeyCode: code,
      })
  }
  await wait(p, `!!document.querySelector('${sidebar}')`)
  await enter('深色主题')
  await wait(
    p,
    "document.querySelector('.sidebar-results').querySelectorAll('[role=option]').length > 0",
  )
  for (const term of ['滑动切换页面', '自动升级内核', '自定义概览卡片']) {
    await enter(term)
    assert.equal(await p.evaluate(`${results}.querySelectorAll('button').length`), 0, term)
  }
  await enter('内核版本')
  assert.deepEqual(
    await p.evaluate(`(()=>{
    const label=document.querySelector('${sidebar}').closest('label'),a=label.getBoundingClientRect(),panel=${results},b=panel.getBoundingClientRect()
    return [a.width,a.height,b.width,a.top-b.bottom,getComputedStyle(panel).backdropFilter,label.querySelectorAll('button').length]
  })()`),
    [184, 32, 320, 6, 'blur(20px) saturate(1.8)', 1],
  )
  await key('Escape', 27)
  await wait(p, `!${results}`)
  assert.equal(await p.evaluate(`document.activeElement.matches('${sidebar}')`), true)
  await p.evaluate(`(()=>{const frame=document.createElement('iframe');frame.hidden=true;document.body.append(frame)
    const store=frame.contentWindow.localStorage
    store.setItem('config/hidden-settings-items',JSON.stringify({'overviewSettings.overviewCardSettings':true}))
    store.setItem('config/split-overview-page','true')
    frame.remove()})()`)
  await enter('自定义概览卡片')
  await wait(p, `${results}.textContent.includes('隐藏设置项')`)
  await key('Enter', 13)
  await wait(p, "!!document.querySelector('.modal-open details label')")
  await p.evaluate(
    `[...document.querySelectorAll('.modal-open details label')].find(e=>e.textContent.includes('自定义概览卡片')).querySelector('input').click()`,
  )
  await key('Escape', 27)
  await wait(p, "!document.querySelector('.modal[role=dialog]')")
  for (let i = 0; i < 2; i++) {
    await enter('自定义概览卡片')
    await wait(p, `!!${results}.querySelector('[role=option]')`)
    await key('Enter', 13)
    await wait(p, "document.activeElement.id.endsWith('.overviewCardSettings') && " + visibleTarget)
  }
  await p.evaluate("document.activeElement.querySelector('button').click()")
  await wait(p, "!!document.querySelector('.modal-open .drag-handle')")
  // Escape is dispatched to the focused element; wait for the dialog's focus handoff.
  await wait(
    p,
    "document.querySelector('.modal-open .modal-box')?.contains(document.activeElement)",
  )
  assert.equal(
    await p.evaluate("document.querySelectorAll('.modal-open .drag-handle').length"),
    await p.evaluate("document.querySelectorAll('.modal-open input[type=checkbox]').length"),
  )
  await key('Escape', 27)
  await wait(p, "!document.querySelector('.modal[role=dialog]')")
  await wait(p, "!!document.querySelector('aside input[role=combobox]')")
  assert.equal(
    await p.evaluate(
      `(()=>{const search=document.querySelector('aside input[role=combobox]').closest('label').getBoundingClientRect(),item=document.querySelector('aside .nav-item').getBoundingClientRect();return Math.abs(search.left-item.left)<.5&&Math.abs(search.right-item.right)<.5&&search.height===32})()`,
    ),
    true,
    'Desktop settings search aligns with the category navigation',
  )
  await search(p, 'aside input[role=combobox]', '字体')
  await wait(p, visibleTarget)
  await sleep(400)
  assert.equal(await p.evaluate(visibleTarget), true)
  assert.equal(
    await p.evaluate(
      "!!document.querySelector('aside h1') && !document.querySelector('.settings-heading')",
    ),
    true,
  )
  console.log('desktop search', await p.evaluate(targetPosition))

  // Change the language from another tab without reloading the settings page.
  const mobile = await h.openProxiesPage({
    viewport: { width: 390, height: 844, mobile: true },
    settings: { 'config/language': 'zh-CN' },
  })
  await mobile.evaluate("location.hash='#/settings?section=generalSettings'")
  const select = `document.querySelector('[id$=".language"] [role=combobox]')`
  await wait(mobile, '!!' + select)
  const origin = await p.evaluate('performance.timeOrigin')
  for (const [locale, option, label, legacyTerm, targetLabel] of [
    ['zh-TW', '繁體中文', '面板語言', '重載配置', '重新載入設定'],
    ['ru-RU', 'Русский', 'Язык', 'Таймаут теста скорости', 'Тайм-аут теста задержки'],
    ['en-US', 'English', 'Language', 'Update configs', 'Update configuration'],
    ['zh-CN', '简体中文', '面板语言', '源IP标签', '源 IP 标签'],
  ]) {
    await mobile.evaluate(select + '.click()')
    const choice = `[...document.querySelectorAll('[role=option]')].find(el => el.innerText.trim() === '${option}')`
    await wait(mobile, '!!' + choice)
    await mobile.evaluate(choice + '.click()')
    for (const tab of [mobile, p]) {
      await wait(
        tab,
        `document.documentElement.lang === '${locale}' && ${select}?.parentElement.innerText.includes('${label}')`,
      )
    }
    const searchInput = "document.querySelector('aside input[role=combobox]')"
    await p.evaluate(
      `(()=>{const e=${searchInput};e.focus();e.value=${JSON.stringify(legacyTerm)};e.dispatchEvent(new Event('input',{bubbles:true}))})()`,
    )
    await wait(
      p,
      `[...document.querySelectorAll('[role=option]')].some(el=>el.innerText.includes(${JSON.stringify(targetLabel)}))`,
    )
    await p.evaluate(
      `(()=>{const e=${searchInput};e.value='';e.dispatchEvent(new Event('input',{bubbles:true}));e.blur()})()`,
    )
  }
  assert.equal(await p.evaluate('performance.timeOrigin'), origin)
  await mobile.close()
  await p.close()
} finally {
  await h.close()
}
