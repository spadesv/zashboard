import assert from 'node:assert/strict'
import { waitFor } from './lib/cdp.mjs'
import { startHarness } from './lib/harness.mjs'
// Click during the first card animation, before its visual bounds match the layout.
const traceFirstOpen = (column) => {
  const selector = `.proxy-page-columns > :nth-child(${column}) [data-index="0"] [data-group-name] > .base-container.bounce-in`
  const start = ({ target }) => {
    if (!target.matches(selector)) return
    removeEventListener('animationstart', start)
    const sourceScale = target.getBoundingClientRect().width / target.offsetWidth
    const frames = []
    target.click()
    requestAnimationFrame(function sample() {
      const panel = document.querySelector('.panel-reveal-panel')
      if (panel && getComputedStyle(panel).visibility === 'visible') {
        const rect = panel.getBoundingClientRect()
        const shade = document.querySelector('.panel-reveal-backdrop')
        const opacity = Number(getComputedStyle(panel).opacity)
        frames.push({
          left: rect.left,
          right: innerWidth - rect.right,
          opacity,
          dim: Number(getComputedStyle(shade).opacity),
          scale: rect.width / panel.offsetWidth,
        })
        if (!panel.classList.contains('panel-reveal-moving')) {
          window.firstOpen = { column, sourceScale, frames }
          return
        }
      }
      requestAnimationFrame(sample)
    })
  }
  addEventListener('animationstart', start)
}

const checkFirstOpen = async (p, column) => {
  const { identifier } = await p.call('Page.addScriptToEvaluateOnNewDocument', {
    source: `(${traceFirstOpen})(${column})`,
  })
  await p.reload()
  assert.notEqual(
    await waitFor(() => p.evaluate(`window.firstOpen?.column === ${column}`), { timeout: 8000 }),
    null,
  )
  await p.call('Page.removeScriptToEvaluateOnNewDocument', { identifier })
  const { sourceScale, frames } = await p.evaluate('window.firstOpen')
  const last = frames.at(-1)
  console.log(p.viewport.width, 'column', column, { sourceScale, frames: frames.length, last })
  assert.ok(sourceScale < 1, 'Click before the card finishes scaling')
  assert.ok(frames.some(({ opacity }) => opacity > 0 && opacity < 1))
  for (const { left, right, opacity, dim, scale } of frames) {
    assert.ok(left >= 0 && right >= 0, `Panel overflow: ${left}, ${right}`)
    assert.ok(Math.abs(left - right) < 0.1, 'The panel stays centered')
    assert.ok(Math.abs(scale - (0.9 + 0.1 * opacity)) < 0.001)
    assert.ok(Math.abs(dim - opacity) < 0.001)
  }
  assert.deepEqual([last.left, last.right, last.opacity], [12, 12, 1])
  await p.click(5, 5)
  assert.notEqual(
    await waitFor(() => p.evaluate("!document.querySelector('.panel-reveal-panel')"), {
      timeout: 8000,
    }),
    null,
  )
}

const h = await startHarness({ groups: 40, nodes: 5, connections: 4 })
try {
  for (const [width, height, folderMode] of [
    [390, 844, 'on'],
    [320, 568, 'on'],
    [430, 932, 'off'],
  ]) {
    const p = await h.openProxiesPage({
      viewport: { width, height, mobile: true },
      settings: { 'config/two-columns': 'true', 'config/proxy-folder-mode-setting': folderMode },
    })
    assert.notEqual(await p.waitForCards(1), null)
    await p.call('Emulation.setTouchEmulationEnabled', { enabled: true })
    if (width === 320 || width === 430) {
      for (const column of [1, 2]) await checkFirstOpen(p, column)
    }
    const card = 'document.querySelector("[data-group-name]")'
    const panel = 'document.querySelector(".panel-reveal-panel")'
    const backdrop = 'document.querySelector(".panel-reveal-backdrop")'
    const wait = async (predicate) =>
      assert.notEqual(
        await waitFor(() => p.evaluate(predicate), { timeout: 8000 }),
        null,
        predicate,
      )
    const errors = []
    await p.evaluate(
      `window.__panelErrors=[];addEventListener('error', e=>window.__panelErrors.push(e.message));addEventListener('unhandledrejection', e=>window.__panelErrors.push(String(e.reason)))`,
    )
    for (let cycle = 0; cycle < 3; cycle++) {
      await p.evaluate(`${card}.click()`)
      await wait(
        `!!${panel} && !!${backdrop} && getComputedStyle(${backdrop}).opacity==='1' && !${panel}.classList.contains('panel-reveal-moving')`,
      )
      const state = await p.evaluate(
        `(()=>{const bg=${backdrop},box=${panel},rect=box.getBoundingClientRect(),controls=['.page-tools','.mobile-folder-topbar','.tab-bar'].filter(s=>document.querySelector(s));return {covered:controls.map(s=>{const r=document.querySelector(s).getBoundingClientRect();return [s,[[r.x+5,r.y+5],[r.right-5,r.bottom-5]].every(([x,y])=>{const hit=document.elementFromPoint(x,y);return hit===bg||box.contains(hit)})]}),blur:getComputedStyle(bg).backdropFilter,grid:getComputedStyle(document.querySelector('.proxy-page-columns')).isolation,rect:[rect.x,rect.y,rect.width,rect.height],panelCount:document.querySelectorAll('.panel-reveal-panel').length}})()`,
      )
      console.log(width, folderMode, cycle, JSON.stringify(state))
      assert.ok(
        state.covered.every(([, ok]) => ok),
        'Background controls must not be clickable above proxy group',
      )
      assert.equal(state.blur, 'blur(16px)')
      assert.equal(state.grid, 'isolate')
      assert.equal(state.panelCount, 1)
      assert.ok(state.rect[2] > 0 && state.rect[3] > 0)
      if (cycle === 1) {
        // The search trigger must remain visible after moving outside its card ancestor.
        const trigger = `${panel}.querySelector('.panel-reveal-header button.opacity-0')`
        await wait(`!!${trigger} && getComputedStyle(${trigger}).opacity==='1'`)
        await p.evaluate(`${trigger}.click()`)
        const input = `${panel}.querySelector('.panel-reveal-header input')`
        await wait(`document.activeElement===${input}`)
        await p.evaluate(
          `${input}.value='Node-001';${input}.dispatchEvent(new Event('input',{bubbles:true}))`,
        )
        await wait(
          `${panel}.querySelector('.panel-reveal-body').innerText.includes('Node-001') && !${panel}.querySelector('.panel-reveal-body').innerText.includes('Node-002')`,
        )
        await p.evaluate(
          `${input}.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));${input}.blur()`,
        )
        await wait(`${panel}.querySelector('.panel-reveal-body').innerText.includes('Node-002')`)
      }
      // Close with a real click in the backdrop, above the content.
      await p.click(5, 5)
      await wait(`!${panel} && !${backdrop}`)
      assert.equal(
        await p.evaluate(
          `getComputedStyle(${card}.querySelector('.base-container')).pointerEvents`,
        ),
        'auto',
      )
      assert.equal(await p.evaluate(`document.querySelectorAll('.panel-reveal-panel').length`), 0)
    }
    // Navigating while a panel is mounted must remove the teleported DOM.
    await p.evaluate(`${card}.click()`)
    await wait(`!!${panel} && !!${backdrop}`)
    await p.evaluate(`location.hash='#/connections'`)
    await wait(`location.hash==='#/connections' && !${panel} && !${backdrop}`)
    const remaining = await p.evaluate('window.__panelErrors')
    assert.deepEqual(remaining, errors)
    await p.close()
  }
} finally {
  await h.close()
}
