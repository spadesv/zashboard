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
  const selector = `[id="setting-${id}"] ${id.endsWith('upgradeDashboard') ? '.dashboard-source-help' : 'button'}`
  await wait(
    p,
    `!!document.querySelector(${JSON.stringify(selector)})?.getClientRects().length && !document.querySelector(${JSON.stringify(selector)})?.disabled && !document.querySelector('.page-enter-active,.page-leave-active')`,
  )
  await p.evaluate('document.fonts.ready.then(()=>true)')
  return selector
}
const checkSourceLayout = async (p, mobile) => {
  const layout = await p.evaluate(`(async()=>{
   await document.fonts.ready
   const el=s=>document.querySelector(s), rect=s=>el(s).getBoundingClientRect()
   const target=rect('.dashboard-source-help'),icon=rect('.dashboard-source-help svg')
   const box=rect('.dialog-confirm'),btn=rect('.confirm-actions button')
   const address=el('.source-address'),credit=el('.source-credit')
   const parts=[...address.children],prefix=parts[0],suffix=parts.at(-1)
   const pre=prefix.getBoundingClientRect(),end=suffix.getBoundingClientRect(),frame=address.getBoundingClientRect()
   const copy=el('.dialog-confirm .copy-feedback-button')
   return {
     help:[target.width,target.height,icon.width,icon.height],
     source:address.textContent, title:address.title,
     singleLine:parts.length===2&&Math.abs(pre.top-end.top)<0.5&&Math.abs(pre.height-20)<0.5&&
       Math.abs(end.height-20)<0.5&&end.right<=frame.right+0.5&&
       getComputedStyle(prefix).textOverflow==='ellipsis'&&getComputedStyle(prefix).whiteSpace==='nowrap'&&
       suffix.textContent==='/dist.zip',
     sharedCopy:!!copy&&getComputedStyle(copy).placeItems==='center'&&
       getComputedStyle(copy).borderTopLeftRadius===getComputedStyle(copy).borderBottomRightRadius,
     font:getComputedStyle(address).fontFamily.includes('Fira Sans')&&getComputedStyle(address).fontWeight==='400',
     credit:[credit.querySelector('a').textContent,credit.querySelector('a').href,getComputedStyle(credit).fontSize,getComputedStyle(credit).lineHeight],
     fits:credit.scrollWidth<=credit.clientWidth&&address.scrollWidth<=address.clientWidth,
     size:[btn.width,btn.height],
     aligned:Math.abs(${mobile ? 'btn.x+btn.width/2-box.x-box.width/2' : 'btn.right-box.right+parseFloat(getComputedStyle(el(".dialog-confirm")).paddingRight)'})<0.5
   }
 })()`)
  assert.deepEqual(layout, {
    help: [28, 28, 16, 16],
    source: 'https://github.com/spadesv/zashboard/releases/latest/download/dist.zip',
    title: 'https://github.com/spadesv/zashboard/releases/latest/download/dist.zip',
    singleLine: true,
    sharedCopy: true,
    font: true,
    credit: ['GitHub', 'https://github.com/spadesv/zashboard', '13px', '20px'],
    fits: true,
    size: mobile ? [144, 44] : [112, 32],
    aligned: true,
  })
}
const checkSourceHelp = async (p, mobile = false) => {
  const source = 'https://github.com/spadesv/zashboard/releases/latest/download/dist.zip'
  const trigger = await goto(p, ...entries[2])
  const upgradeCount = h.mock.counters.dashboardUpgrades
  await p.evaluate(`document.querySelector(${JSON.stringify(trigger)}).click()`)
  await wait(p, `!!document.querySelector('.dialog-confirm button[aria-label] svg rect[rx="2"]')`)
  await checkSourceLayout(p, mobile)
  const copied = await p.evaluate(`(async () => {
    const button = document.querySelector('.dialog-confirm button[aria-label]')
    const descriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
    const originalExec = document.execCommand
    const originalLabel = button.getAttribute('aria-label')
    const stat = () => button.querySelector('svg')?.classList.contains('text-success')
    let captured = ''
    const until = async (predicate) => {
      const deadline = performance.now() + 5000
      while (performance.now() < deadline) {
        if (predicate()) return true
        await new Promise(resolve => setTimeout(resolve, 20))
      }
      return false
    }
    try {
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
        writeText: async value => { captured = value }
      } })
      button.click()
      const live = document.querySelector('.dialog-confirm [aria-live=polite]')
      const check = await until(() => stat() && live.textContent === button.getAttribute('aria-label') && button.getAttribute('aria-label') !== originalLabel)
      const reset = await until(() => !stat() && !live.textContent && button.getAttribute('aria-label') === originalLabel)
      const url = captured
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined })
      document.execCommand = command => {
        if (command !== 'copy') return false
        const selected = [...document.querySelectorAll('textarea[readonly]')].find(e => e.selectionStart === 0 && e.selectionEnd === e.value.length)
        if (!selected) return false
        captured = selected.value
        return true
      }
      captured = ''
      button.click()
      const fallback = await until(stat)
      return { check, reset, url, fallback, fallbackUrl: captured, actions: document.querySelectorAll('.dialog-confirm .confirm-actions button').length }
    } finally {
      if (descriptor) Object.defineProperty(navigator, 'clipboard', descriptor)
      else delete navigator.clipboard
      document.execCommand = originalExec
    }
  })()`)
  assert.deepEqual(copied, {
    check: true,
    reset: true,
    url: source,
    fallback: true,
    fallbackUrl: source,
    actions: 1,
  })
  await p.evaluate(`document.querySelector('.dialog-confirm .confirm-actions button').click()`)
  await wait(p, "!document.querySelector('.modal[role=dialog]')")
  await p.evaluate(`document.querySelector(${JSON.stringify(trigger)}).click()`)
  await wait(p, `!!document.querySelector('.dialog-confirm button[aria-label] svg rect[rx="2"]')`)
  await p.evaluate(`document.querySelector('.dialog-confirm .confirm-actions button').click()`)
  await wait(p, "!document.querySelector('.modal[role=dialog]')")
  assert.equal(h.mock.counters.dashboardUpgrades, upgradeCount)
}
const checkDirectUpgrade = async (p) => {
  await goto(p, ...entries[2])
  const button = `[id="setting-${entries[2][1]}"] > button.setting-action`
  const fail = (dashboardError) =>
    fetch('http://127.0.0.1:' + h.mock.port + '/__mock/control', {
      method: 'POST',
      body: JSON.stringify({ dashboardError }),
    })
  await fail('dashboard-failure-test')
  try {
    await p.evaluate(`document.querySelector(${JSON.stringify(button)}).click()`)
    await wait(p, "document.body.textContent.includes('dashboard-failure-test')")
  } finally {
    await fail('')
  }
  const before = h.mock.counters.dashboardUpgrades
  const navigation = await p.evaluate('performance.timeOrigin')
  await p.evaluate(`document.querySelector(${JSON.stringify(button)}).click()`)
  assert.notEqual(
    await waitFor(() => h.mock.counters.dashboardUpgrades === before + 1, { timeout: 12000 }),
    null,
  )
  assert.equal(await p.evaluate("!!document.querySelector('.dialog-confirm')"), false)
  await wait(
    p,
    "['升级完成','已完成升級','Upgrade complete','Обновление завершено'].some(text=>document.body.textContent.includes(text))",
  )
  await p.evaluate(`document.querySelector(${JSON.stringify(button)}).click()`)
  await wait(p, `performance.timeOrigin !== ${navigation} && document.readyState === 'complete'`)
  assert.equal(h.mock.counters.dashboardUpgrades, before + 1)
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
          if (id.endsWith('upgradeDashboard')) await checkSourceLayout(p, false)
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
    await checkSourceHelp(p)
    await checkDirectUpgrade(p)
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
    await pMobile.call('Emulation.setDeviceMetricsOverride', {
      width: 320,
      height: 640,
      mobile: true,
      deviceScaleFactor: 1,
    })
    await pMobile.evaluate("document.documentElement.style.fontSize='125%'")
    await checkSourceHelp(pMobile, true)
    await checkDirectUpgrade(pMobile)
  } finally {
    await pMobile.close()
  }
} finally {
  await h.close()
}
