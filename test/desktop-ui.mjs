import assert from 'node:assert/strict'
import { sleep, waitFor } from './lib/cdp.mjs'
import { startHarness } from './lib/harness.mjs'
const h = await startHarness({ groups: 28, nodes: 18, connections: 70 })
const out = process.env.DESKTOP_SCREEN_DIR
const wait = async (p, expr) =>
  assert.notEqual(await waitFor(() => p.evaluate(expr), { timeout: 12000 }), null, expr)
const dialog = "document.querySelector('.modal.modal-open[role=dialog]:not([inert])')"
const controls = `[...${dialog}.querySelectorAll('a[href],button,input,select,textarea,[tabindex]')].filter(e=>e.tabIndex>=0&&!e.matches(':disabled')&&!e.closest('[inert]')&&e.getClientRects().length&&getComputedStyle(e).visibility==='visible')`
const key = async (p, k, shift = false) => {
  const windowsVirtualKeyCode = k === 'Tab' ? 9 : 27
  for (const type of ['keyDown', 'keyUp'])
    await p.call('Input.dispatchKeyEvent', {
      type,
      key: k,
      code: k,
      windowsVirtualKeyCode,
      modifiers: shift ? 8 : 0,
    })
}
const markAndClick = async (p, expression) => {
  assert.equal(
    await p.evaluate(
      `(()=>{const e=${expression};if(!e)return false;e.setAttribute('data-desktop-test-trigger','');e.focus();e.click();return true})()`,
    ),
    true,
    expression,
  )
}
const checkDialog = async (p, width, route) => {
  await wait(p, `!!${dialog} && !!${dialog}.querySelector('.modal-box')`)
  // Large software-rendered viewports can take longer to finish the scale transition.
  // Inspect only once the dialog has reached its final rendered state.
  await wait(
    p,
    `(()=>{const m=${dialog},box=m?.querySelector('.modal-box');return !!box && !m.classList.contains('modal-enter-active') && ['none','matrix(1, 0, 0, 1, 0, 0)'].includes(getComputedStyle(box).transform) && getComputedStyle(document.querySelector('.home-page')).filter==='blur(8px)'})()`,
  )
  if (width === 1920) {
    assert.equal(
      await p.evaluate("getComputedStyle(document.querySelector('#app-content')).backgroundImage"),
      'none',
    )
    assert.match(
      await p.evaluate("getComputedStyle(document.querySelector('.home-page')).backgroundImage"),
      /favicon\.svg/,
    )
  }
  const visual = await p.evaluate(
    `(()=>{const m=${dialog},box=m.querySelector('.modal-box'),head=m.querySelector('.dialog-heading'),close=head.querySelector('button[aria-label=关闭]'),bg=m.querySelector('.modal-backdrop'),r=box.getBoundingClientRect();return {radius:getComputedStyle(box).borderRadius,pageBlur:getComputedStyle(document.querySelector('.home-page')).filter,blur:getComputedStyle(bg).backdropFilter,shade:getComputedStyle(bg).backgroundColor,heading:Math.round(head.getBoundingClientRect().height),close:Math.round(close.getBoundingClientRect().width),contained:r.left>=0&&r.right<=innerWidth+1&&r.top>=0&&r.bottom<=innerHeight+1,covered:bg===document.elementFromPoint(5,5)}})()`,
  )
  assert.equal(visual.radius, '16px')
  assert.equal(visual.blur, 'none')
  assert.equal(visual.pageBlur, 'blur(8px)')
  assert.equal(visual.shade, 'rgba(0, 0, 0, 0.3)')
  assert(visual.heading >= 48)
  assert.equal(visual.close, 32)
  assert.equal(visual.covered, true)
  assert.equal(visual.contained, true)
  await p.evaluate(`${controls}.at(-1).focus()`)
  await key(p, 'Tab')
  assert.equal(await p.evaluate(`document.activeElement===${controls}.at(0)`), true)
  await key(p, 'Tab', true)
  assert.equal(await p.evaluate(`document.activeElement===${controls}.at(-1)`), true)
  if (out && width === 1280) await p.screenshot(`${out}/${width}-${route}-dialog.png`)
  await key(p, 'Escape')
  await wait(p, `!${dialog}`)
  await wait(p, "document.activeElement?.hasAttribute('data-desktop-test-trigger')")
  await p.evaluate("document.activeElement.removeAttribute('data-desktop-test-trigger')")
  console.log(width, route, 'dialog', JSON.stringify(visual))
}
try {
  await h.setMockControl({
    rules: Array.from({ length: 100 }, (_, i) => ({
      type: 'Domain',
      payload: `example-${i}.com`,
      proxy: 'Group-001',
      size: 1,
    })),
  })
  for (const [width, height, collapsed] of [
    [1024, 768, false],
    [1280, 800, false],
    [1920, 1080, true],
    [2560, 1440, false],
    [3840, 2160, true],
  ]) {
    const p = await h.openProxiesPage({
      viewport: { width, height, mobile: false },
      settings: {
        'config/language': 'zh-CN',
        'config/custom-background-image': width === 1920 ? './favicon.svg' : '',
        'config/split-overview-page': 'true',
        'config/is-sidebar-collapsed': String(collapsed),
        'config/appearance-mode': 'light',
        'config/default-theme': width === 1920 ? 'light' : 'dark',
        'config/auto-connection-check': 'false',
        'config/proxy-folder-mode-setting': 'on',
      },
    })
    for (const route of ['overview', 'proxies', 'connections', 'logs', 'rules', 'settings']) {
      // The router updates the active link before the outgoing toolbar unmounts.
      await p.evaluate(
        `document.querySelector('.mobile-topbar, aside')?.setAttribute('data-outgoing-bar', '');location.hash='#/${route}'`,
      )
      await wait(
        p,
        `location.hash.startsWith('#/${route}') && !document.querySelector('[data-outgoing-bar], .page-leave-active, .page-enter-active') && document.querySelector('${route === 'settings' ? '.settings-heading, aside' : '.mobile-topbar'}')!==null`,
      )
      await sleep(650)
      const r = await p.evaluate(
        `(()=>{const bar=document.querySelector('.mobile-topbar'),visible=e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);return r.width>0&&r.height>0&&s.visibility==='visible'&&s.display!=='none'&&s.opacity!=='0'},cs=[...bar?.querySelectorAll('button,input,select')??[]].filter(visible),b=bar?.getBoundingClientRect(),nav=document.querySelector('.sidebar .nav-item');return {bar:b?Math.round(b.height):null,navRadius:getComputedStyle(nav).borderRadius,issues:cs.filter(e=>{const r=e.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return r.left<-.5||r.right>innerWidth+.5||r.y<-.5||r.bottom>innerHeight+.5||!(e===hit||e.contains(hit)||hit?.contains(e))}).map(e=>e.innerText||e.title||e.placeholder||e.className),input:cs.filter(e=>e.tagName==='INPUT').map(e=>e.clientWidth)}})()`,
      )
      assert.deepEqual(r.issues, [], `${width} ${route}`)
      assert(r.input.every((w) => w >= 48))
      assert.equal(r.navRadius, collapsed && route !== 'settings' ? '14px' : '12px')
      if (route !== 'settings') assert.equal(r.bar, route === 'overview' ? 60 : 52)
      if (route === 'overview') {
        assert.equal(
          await p.evaluate(
            "getComputedStyle(document.querySelector('.overview-heading-name')).fontSize",
          ),
          '16px',
        )
        assert.equal(
          await p.evaluate(
            "document.querySelectorAll('.overview-heading button[role=radio]').length",
          ),
          3,
        )
        assert.equal(
          await p.evaluate("!!document.querySelector('.sidebar input[role=combobox]')"),
          !collapsed,
        )
      }
      if (out && width === 1280) await p.screenshot(`${out}/${width}-${route}.png`)
      console.log(width, route, JSON.stringify(r))
      if (width === 1280 || route === 'overview') {
        if (route === 'overview') {
          await p.evaluate("location.hash='#/settings?section=overviewSettings'")
          await wait(
            p,
            "!!document.querySelector('[id$=overviewCardSettings] button')?.getClientRects().length",
          )
        }
        const button =
          route === 'overview'
            ? "document.querySelector('[id$=overviewCardSettings] button')"
            : route === 'settings'
              ? "[...document.querySelectorAll('aside button')].find(e=>e.innerText.trim()==='自定义') ?? document.querySelector('button[title=自定义设置页]')"
              : "document.querySelector('.page-tools .btn.btn-circle.btn-sm')"
        await markAndClick(p, button)
        await checkDialog(p, width, route)
      }
    }
    if (width === 1280) {
      // Open source labels from connection details, then dismiss without editing.
      await p.evaluate("location.hash='#/connections'")
      await wait(p, "!!document.querySelector('tbody tr.cursor-pointer')")
      await sleep(350)
      await p.evaluate("document.querySelector('tbody tr.cursor-pointer').click()")
      await wait(p, `!!${dialog}?.querySelector('button[title="源 IP 标签"]')`)
      await sleep(400)
      const headingLayout = await p.evaluate(
        `(()=>{const head=${dialog}.querySelector('.dialog-heading'),title=head.querySelector('.dialog-title').getBoundingClientRect(),labels=head.querySelector('button[title="源 IP 标签"]').getBoundingClientRect(),close=head.querySelector('button[aria-label=关闭]').getBoundingClientRect();return labels.left>=title.right && close.left>=labels.right})()`,
      )
      assert.equal(headingLayout, true)
      await p.evaluate(
        `(()=>{const e=${dialog}.querySelector('button[title="源 IP 标签"]');e.focus();e.click()})()`,
      )
      await wait(p, "document.querySelectorAll('.modal.modal-open[role=dialog]').length===2")
      await sleep(400)
      const layers = await p.evaluate(
        `[...document.querySelectorAll('.modal.modal-open[role=dialog]')].map(e=>({inert:e.inert,blur:getComputedStyle(e.querySelector('.modal-backdrop')).backdropFilter,alpha:getComputedStyle(e).backgroundColor}))`,
      )
      assert.equal(layers.filter((e) => e.inert).length, 1)
      assert(layers.every((e) => e.blur === 'none'))
      assert.equal(
        await p.evaluate("getComputedStyle(document.querySelector('.home-page')).filter"),
        'blur(8px)',
      )
      await key(p, 'Escape')
      await wait(p, "document.querySelectorAll('.modal.modal-open[role=dialog]').length===1")
      await wait(p, "document.activeElement?.title==='源 IP 标签'")
      await key(p, 'Escape')
      await wait(p, `!${dialog}`)
      console.log('Nested dialog dismissal and focus restoration', JSON.stringify(layers))
    }
    await p.close()
  }
} finally {
  await h.close()
}
