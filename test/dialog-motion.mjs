import assert from 'node:assert/strict'
import { waitFor } from './lib/cdp.mjs'
import { startHarness } from './lib/harness.mjs'

const h = await startHarness({ groups: 3, nodes: 4, connections: 2 })
const themes = ['light', 'dark', 'glacier-light', 'glacier-dark', 'carbon-light', 'carbon-dark']
const locales = ['zh-CN', 'zh-TW', 'en-US', 'ru-RU']
const entries = [
  ['overviewSettings', 'overviewSettings.overviewCardSettings'],
  ['backendSettings', 'backendSettings.upgradeCore'],
  ['generalSettings', 'generalSettings.zashboardSettings.actions.upgradeDashboard'],
]
const settings = {
  'config/language': 'zh-CN',
  'config/appearance-mode': 'light',
  'config/default-theme': 'glacier-dark',
  'config/is-sidebar-collapsed': 'false',
  'config/split-overview-page': 'true',
  'config/auto-ip-check': 'false',
  'config/auto-connection-check': 'false',
  'config/check-upgrade-core': 'false',
  'setup/api-list': JSON.stringify([
    {
      uuid: 'perf',
      type: 'clash',
      protocol: 'http',
      host: '127.0.0.1',
      port: String(h.mock.port),
      password: '',
      secondaryPath: '',
      label: 'Perf',
      allowCoreUpgrade: true,
    },
  ]),
}
const wait = async (p, expression) =>
  assert.notEqual(
    await waitFor(() => p.evaluate(expression), { timeout: 12000, interval: 25 }),
    null,
    expression,
  )
const modal = '.modal.modal-open[role=dialog]:not([inert])'

// Capture the real rendered frames, including the enter-from and leave-to states.
const sample = (p, selector, opening) =>
  p.evaluate(`(async () => {
    const frames = [];
    const next = () => new Promise(resolve => requestAnimationFrame(resolve));
    const target = document.querySelector(${JSON.stringify(selector)});
    if (!target) throw Error('Missing dialog trigger');
    target.focus({preventScroll:true});
    target.click();
    let seen = false;
    for (let i = 0; i < 180; i++) {
      await next();
      const m = document.querySelector(${JSON.stringify(modal)});
      if (!m) {
        if (seen || !${opening}) return frames;
        continue;
      }
      seen = true;
      const b = m.querySelector('.modal-box'), s = getComputedStyle(b), r = b.getBoundingClientRect();
      const t = m.querySelector('.dialog-title').getBoundingClientRect();
      const bg = getComputedStyle(m.querySelector('.modal-backdrop'));
      const page = getComputedStyle(document.querySelector('.home-page'));
      const active = m.classList.contains(${JSON.stringify(opening ? 'modal-enter-active' : 'modal-leave-active')});
      frames.push({active, x:r.x, y:r.y, width:r.width, height:r.height, titleY:t.y,
        transform:s.transform, properties:s.transitionProperty, duration:s.transitionDuration,
        opacity:Number(s.opacity), backdrop:Number(bg.opacity), blur:page.filter,
        backdropDuration:bg.transitionDuration, blurDuration:page.transitionDuration,
        drawer:m.classList.contains('mobile-sheet')});
      if (${opening} && !active && s.opacity === '1') return frames;
    }
    throw Error('Dialog transition did not settle');
  })()`)
const checkDesktop = (frames, settled, label) => {
  assert(
    frames.some((f) => f.active),
    `${label}: transition was not sampled`,
  )
  for (const f of frames) {
    for (const field of ['x', 'y', 'width', 'height', 'titleY'])
      assert(
        Math.abs(f[field] - settled[field]) < 0.1,
        JSON.stringify({ label, field, f, settled }),
      )
    assert.equal(f.drawer, false, label)
    if (f.active) {
      assert.equal(f.properties, 'opacity', label)
      assert.equal(f.duration, '0.25s', label)
      assert.equal(f.backdropDuration, '0.25s', label)
      assert.equal(f.blurDuration, '0.25s', label)
      assert(Math.abs(f.opacity - f.backdrop) < 0.03, JSON.stringify({ label, f }))
    }
  }
  assert(
    frames.some((f) => f.opacity < 0.98),
    `${label}: fade was not sampled`,
  )
}
const goto = async (p, section, id) => {
  await p.evaluate(`location.hash='#/settings?section=${section}'`)
  const selector = `[id="setting-${id}"] button`
  await wait(
    p,
    `!!document.querySelector(${JSON.stringify(selector)})?.getClientRects().length && !document.querySelector(${JSON.stringify(selector)})?.disabled && !document.querySelector('.page-enter-active,.page-leave-active')`,
  )
  await p.evaluate('document.fonts.ready.then(()=>true)')
  return selector
}
try {
  const p = await h.openProxiesPage({
    viewport: { width: 1440, height: 900, mobile: false },
    settings,
  })
  try {
    await p.evaluate(
      `(()=>{const frame=document.createElement('iframe');frame.hidden=true;document.body.append(frame);window.dialogStore=frame.contentWindow.localStorage})()`,
    )
    for (const theme of themes) {
      for (const locale of locales) {
        await p.evaluate(
          `dialogStore.setItem('config/default-theme', '${theme}');dialogStore.setItem('config/language','${locale}')`,
        )
        await wait(
          p,
          `document.documentElement.dataset.theme==='${theme}' && document.documentElement.lang==='${locale}'`,
        )
        for (const [section, id] of entries) {
          const trigger = await goto(p, section, id)
          const enter = await sample(p, trigger, true)
          const settled = enter.at(-1)
          assert.equal(settled.opacity, 1)
          assert.equal(settled.blur, 'blur(8px)')
          checkDesktop(enter, settled, `${theme}/${locale}/${id} enter`)
          const leave = await sample(p, `${modal} .dialog-heading button`, false)
          checkDesktop(leave, settled, `${theme}/${locale}/${id} leave`)
          await wait(
            p,
            `!document.querySelector('.modal[role=dialog]') && getComputedStyle(document.querySelector('.home-page')).filter==='none' && document.activeElement===document.querySelector(${JSON.stringify(trigger)})`,
          )
        }
        console.log('Desktop fade:', theme, locale, '3 dialogs')
      }
    }
    await p.call('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
    })
    const trigger = await goto(p, ...entries[0])
    const open = await sample(p, trigger, true)
    assert(open.every((f) => !f.active && f.opacity === 1 && f.transform === 'none'))
    await p.evaluate(`document.querySelector('${modal} .dialog-heading button').click()`)
    await wait(
      p,
      `!document.querySelector('.modal[role=dialog]') && getComputedStyle(document.querySelector('.home-page')).filter==='none'`,
    )
    console.log('Desktop reduced motion passed.')
  } finally {
    await p.close()
  }

  const pMobile = await h.openProxiesPage({
    viewport: { width: 390, height: 844, mobile: true },
    settings,
  })
  try {
    for (const [section, id] of entries) {
      const trigger = await goto(pMobile, section, id)
      const enter = await sample(pMobile, trigger, true)
      const settled = enter.at(-1)
      assert(enter.some((f) => f.active && f.y > settled.y + 5))
      assert(
        enter
          .filter((f) => f.active)
          .every(
            (f) =>
              f.drawer && f.properties === 'transform, opacity' && f.duration === '0.35s, 0.25s',
          ),
      )
      const leave = await sample(pMobile, `${modal} .dialog-heading button`, false)
      assert(leave.some((f) => f.active && f.y > settled.y + 5))
      assert(leave.filter((f) => f.active).every((f) => f.drawer && f.duration === '0.35s, 0.25s'))
      await wait(pMobile, "!document.querySelector('.modal[role=dialog]')")
    }
    console.log('Mobile sheets retain 350ms translation and 250ms fade.')
  } finally {
    await pMobile.close()
  }
} finally {
  await h.close()
}
