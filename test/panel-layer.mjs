import assert from 'node:assert/strict'
import { waitFor } from './lib/cdp.mjs'
import { startHarness } from './lib/harness.mjs'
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
