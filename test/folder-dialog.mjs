import assert from 'node:assert/strict'
import { sleep, waitFor } from './lib/cdp.mjs'
import { startHarness } from './lib/harness.mjs'
const h = await startHarness({ groups: 24, nodes: 5, connections: 3 })
const gear = ".mobile-folder-topbar button[title='管理文件夹']"
const dialog = '.modal.modal-open[role=dialog]'
const box = dialog + ' .modal-box'
const until = async (p, expr, timeout = 10000) =>
  assert.notEqual(await waitFor(() => p.evaluate(expr), { timeout, interval: 50 }), null, expr)
const click = async (p, expr) => {
  await until(p, `!!(${expr})`)
  await p.evaluate(
    `(${expr}).scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'})`,
  )
  await until(
    p,
    `(()=>{const e=${expr};if(!e)return false;const r=e.getBoundingClientRect();return r.width&&r.height&&e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))})()`,
  )
  const xy = await p.evaluate(
    `(()=>{const r=(${expr}).getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`,
  )
  await p.click(...xy)
}
const sel = (s) => 'document.querySelector(' + JSON.stringify(s) + ')'
const state = (p) => p.evaluate("JSON.parse(localStorage.getItem('config/proxy-folders'))")
const key = async (p, key, code) => {
  for (const type of ['keyDown', 'keyUp'])
    await p.call('Input.dispatchKeyEvent', { type, key, code: key, windowsVirtualKeyCode: code })
}
const geometry = (p) =>
  p.evaluate(
    `(()=>{const r=document.querySelector('.proxy-page-columns').getBoundingClientRect();return {x:r.x,width:r.width}})()`,
  )
const inspect = (p) =>
  p.evaluate(
    `(()=>{const d=document.querySelector('${dialog}'),b=d.querySelector('.modal-box'),r=b.getBoundingClientRect(),css=getComputedStyle(b);return {x:r.x,y:r.y,w:r.width,h:r.height,bottom:r.bottom,drawer:d.classList.contains('mobile-sheet'),head:d.querySelectorAll('.dialog-heading').length,blur:getComputedStyle(document.querySelector('.home-page')).filter,backdrop:getComputedStyle(d.querySelector('.modal-backdrop')).backdropFilter,scrollWidth:b.scrollWidth,clientWidth:b.clientWidth,radius:css.borderRadius}})()`,
  )
const open = async (p, mobile) => {
  await click(p, sel(gear))
  await until(
    p,
    `!!document.querySelector('${dialog}')&&!document.querySelector('${dialog}').getAnimations({subtree:true}).some(a=>a.playState==='running'&&(a.effect?.target?.closest?.('.modal-box,.modal-backdrop')))`,
  )
  await until(
    p,
    `document.querySelector('${box}')?.contains(document.activeElement)&&!document.querySelector('.modal-enter-active,.modal-leave-active')`,
  )
  await until(
    p,
    `getComputedStyle(document.querySelector('.home-page')).filter===${JSON.stringify(mobile ? 'none' : 'blur(8px)')}`,
  )
}
const close = async (p) => {
  await click(p, sel(dialog + " button[aria-label='关闭']"))
  await until(p, `!document.querySelector('${dialog}')`)
  await until(p, "getComputedStyle(document.querySelector('.home-page')).filter==='none'")
}
const folderRow = (name) =>
  `[...document.querySelectorAll('${dialog} .folder-drag-handle')].map(e=>e.parentElement).find(e=>e.textContent.includes(${JSON.stringify(name)}))`
try {
  for (const [width, height, mobile] of [
    [1440, 900, false],
    [1024, 768, false],
    [390, 844, true],
    [320, 640, true],
  ]) {
    const p = await h.openProxiesPage({
      viewport: { width, height, mobile },
      settings: {
        'config/language': 'zh-CN',
        'config/default-theme': 'carbon-dark',
        'config/appearance-mode': 'light',
        'config/proxy-folder-mode-setting': 'on',
        'config/auto-connection-check': 'false',
        'config/check-upgrade-core': 'false',
        'config/proxy-folders': JSON.stringify({
          seeded: true,
          activeId: '__all__',
          folders: [
            {
              id: 'a',
              name: '策略组',
              order: 0,
              rules: [{ type: 'auto', value: 'hasGroup' }],
              manualIncludes: [],
            },
            {
              id: 'b',
              name: '节点组',
              order: 1,
              rules: [{ type: 'auto', value: 'nodeOnly' }],
              manualIncludes: [],
            },
          ],
        }),
      },
    })
    try {
      if (mobile) await p.call('Emulation.setTouchEmulationEnabled', { enabled: true })
      if (width === 320) await p.evaluate("document.documentElement.style.fontSize='125%'")
      await until(
        p,
        `!!${sel(gear)}&&!document.querySelector('[data-outgoing-bar],.page-enter-active,.page-leave-active')`,
      )
      const before = await geometry(p)
      await open(p, mobile)
      const g = await inspect(p)
      console.log(width, 'open', g)
      assert.equal(g.drawer, mobile)
      assert.equal(g.head, 1)
      assert(g.x >= -0.5 && g.x + g.w <= width + 0.5 && g.bottom <= height + 0.5)
      assert(g.scrollWidth <= g.clientWidth + 1)
      assert.deepEqual(await geometry(p), before)
      assert.equal(g.blur, mobile ? 'none' : 'blur(8px)')
      if (process.env.FOLDER_SCREENSHOTS)
        await p.screenshot(process.env.FOLDER_SCREENSHOTS + '/' + width + '-list.png')
      await click(p, sel(dialog + " input[placeholder='新文件夹名称']"))
      await p.call('Input.insertText', { text: '测试文件夹' })
      await key(p, 'Enter', 13)
      await until(
        p,
        "JSON.parse(localStorage.getItem('config/proxy-folders')).folders.some(f=>f.name==='测试文件夹')",
      )
      // Verify real native drag sorting in desktop.
      if (width === 1440) {
        const get = (name) =>
          p.evaluate(
            `(()=>{const r=(${folderRow(name)}).querySelector('.folder-drag-handle').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`,
          )
        const from = await get('测试文件夹'),
          to = await get('策略组')
        await p.call('Input.dispatchMouseEvent', {
          type: 'mousePressed',
          x: from[0],
          y: from[1],
          button: 'left',
          buttons: 1,
          clickCount: 1,
        })
        for (let i = 1; i <= 16; i++) {
          await p.call('Input.dispatchMouseEvent', {
            type: 'mouseMoved',
            x: from[0] + ((to[0] - from[0]) * i) / 16,
            y: from[1] + ((to[1] - from[1]) * i) / 16,
            button: 'left',
            buttons: 1,
          })
          await sleep(18)
        }
        await p.call('Input.dispatchMouseEvent', {
          type: 'mouseReleased',
          x: to[0],
          y: to[1],
          button: 'left',
          buttons: 0,
          clickCount: 1,
        })
        await until(
          p,
          "JSON.parse(localStorage.getItem('config/proxy-folders')).folders[0].name==='测试文件夹'",
          3000,
        )
        console.log('native folder drag reorder PASS')
      }
      await click(p, `(${folderRow('测试文件夹')}).querySelector('button')`)
      await until(p, `!!${sel(dialog + " input[placeholder='文件夹名称']")}`)
      const edit = await inspect(p)
      console.log(width, 'edit', edit)
      assert(edit.scrollWidth <= edit.clientWidth + 1)
      assert.equal(
        await p.evaluate(`${sel(dialog + " input[placeholder='文件夹名称']")}.value`),
        '测试文件夹',
      )
      await click(
        p,
        `[...document.querySelectorAll('${dialog} button')].find(e=>e.textContent.includes('添加规则'))`,
      )
      await until(p, `!!${sel(dialog + " input[placeholder='^(JP|KR)-']")}`)
      await click(p, sel(dialog + " input[placeholder='^(JP|KR)-']"))
      await p.call('Input.insertText', { text: '^Group-00' })
      await until(
        p,
        "JSON.parse(localStorage.getItem('config/proxy-folders')).folders.some(f=>f.name==='测试文件夹'&&f.rules[0]?.pattern==='^Group-00')",
      )
      await click(p, sel(dialog + " input[placeholder='搜索策略组']"))
      await p.call('Input.insertText', { text: 'Group-020' })
      await until(
        p,
        `[...document.querySelectorAll('${dialog} label')].some(e=>e.textContent.includes('Group-020'))`,
      )
      await click(
        p,
        `[...document.querySelectorAll('${dialog} label')].find(e=>e.textContent.includes('Group-020')).querySelector('input')`,
      )
      await until(
        p,
        "JSON.parse(localStorage.getItem('config/proxy-folders')).folders.some(f=>f.name==='测试文件夹'&&f.manualIncludes.includes('Group-020'))",
      )
      if (process.env.FOLDER_SCREENSHOTS)
        await p.screenshot(process.env.FOLDER_SCREENSHOTS + '/' + width + '-edit.png')
      if (!mobile) {
        await key(p, 'Escape', 27)
        await until(p, `!document.querySelector('${dialog}')`)
        await until(p, `document.activeElement===${sel(gear)}`)
      } else await close(p)
      await until(p, "getComputedStyle(document.querySelector('.home-page')).filter==='none'")
      assert.equal(await p.evaluate(`${sel(gear)}.getAttribute('aria-expanded')`), 'false')
      await open(p, mobile)
      await until(p, `!!${sel(dialog + " input[placeholder='新文件夹名称']")}`)
      const saved = await state(p)
      assert(
        saved.folders.some((f) => f.name === '测试文件夹' && f.rules[0]?.pattern === '^Group-00'),
      )
      if (width === 390) {
        // The standard sheet keeps the existing swipe-to-close behavior.
        const point = await p.evaluate(
          `(()=>{const r=document.querySelector('${dialog} .dialog-heading').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()`,
        )
        await p.call('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] })
        for (let i = 1; i <= 5; i++) {
          await p.call('Input.dispatchTouchEvent', {
            type: 'touchMove',
            touchPoints: [{ x: point.x, y: point.y + 22 * i }],
          })
          await sleep(18)
        }
        await p.call('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
        await until(p, `!document.querySelector('${dialog}')`)
      } else if (width === 1440) {
        // A transient modal must not reopen when navigating back or refreshing.
        await p.evaluate("location.hash='#/settings'")
        await until(
          p,
          "!document.querySelector('.modal.modal-open[role=dialog]')&&!!document.querySelector('aside input[role=combobox]')",
        )
        await p.evaluate("location.hash='#/proxies'")
        await until(
          p,
          `!!${sel(gear)}&&!document.querySelector('[data-outgoing-bar],.page-enter-active,.page-leave-active')`,
        )
        assert.equal(await p.evaluate(`!!document.querySelector('${dialog}')`), false)
        await open(p, false)
        await p.reload()
        await until(
          p,
          `!!${sel(gear)}&&!document.querySelector('[data-outgoing-bar],.page-enter-active,.page-leave-active')`,
        )
        assert.equal(await p.evaluate(`!!document.querySelector('${dialog}')`), false)
        assert((await state(p)).folders.some((f) => f.name === '测试文件夹'))
      } else await close(p)
      console.log(width, 'create/edit/preview/close/reopen PASS')
    } finally {
      await p.close()
    }
  }
} finally {
  await h.close()
}
