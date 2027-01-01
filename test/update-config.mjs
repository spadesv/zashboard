import assert from 'node:assert/strict'
import { waitFor } from './lib/cdp.mjs'
import { startHarness } from './lib/harness.mjs'

const h = await startHarness({ groups: 2, nodes: 3, connections: 2, appUrl: process.env.APP_URL })
const path = '/etc/mihomo/config.yaml'
const payload = 'mixed-port: 7890\nproxies: []\n'
try {
  for (const width of [320, 1440]) {
    const page = await h.openProxiesPage({
      viewport: { width, height: width === 320 ? 640 : 900, mobile: width === 320 },
      settings: {
        'config/language': 'en-US',
        'config/default-theme': width === 320 ? 'glacier-light' : 'carbon-light',
        'config/appearance-mode': 'light',
      },
    })
    const run = page.evaluate
    const until = async (expr) =>
      assert.notEqual(await waitFor(() => run(expr), { timeout: 10000 }), null, expr)
    await run(`{
      document.documentElement.style.fontSize='${width === 320 ? 125 : 100}%'
      window.puts=[]
      const {open,send}=XMLHttpRequest.prototype
      XMLHttpRequest.prototype.open=function(method,url,...args){
        this.configURL=method==='PUT'&&new URL(url,location.href).pathname==='/configs'?url:null
        return open.call(this,method,url,...args)
      }
      XMLHttpRequest.prototype.send=function(body){
        if(this.configURL) puts.push([new URL(this.configURL,location.href).search,JSON.parse(body)])
        return send.call(this,body)
      }
      window.findConfig = selector=>document.querySelector('.modal-open .modal-box '+selector)
      location.hash='#/settings?section=backendSettings'
    }`)
    const trigger = 'document.querySelector(\'button[aria-label="Update configuration"]\')'
    const input = "findConfig('input[type=text]')"
    const yaml = "findConfig('textarea')"
    const submit = "findConfig('.btn-primary')"
    const fill = (field, value) =>
      run(
        `{ const el=${field};el.value=${JSON.stringify(value)};el.dispatchEvent(new Event('input',{bubbles:true})) }`,
      )
    await until(trigger)
    for (const mode of ['path', 'payload']) {
      await run(trigger + '.click()')
      await until(input + " && !document.querySelector('.modal-enter-active,.modal-leave-active')")
      assert.ok(
        await run(`!${yaml} && ${submit}.disabled && !findConfig('input[type=checkbox]').checked`),
      )
      if (mode === 'path') {
        for (const [lang, label] of [
          ['zh-CN', '文件路径'],
          ['zh-TW', '檔案路徑'],
          ['ru-RU', 'Путь к файлу'],
          ['en-US', 'File path'],
        ]) {
          await run(`{
            const frame=document.createElement('iframe')
            frame.hidden=true
            document.body.append(frame)
            frame.contentWindow.localStorage.setItem('config/language','${lang}')
            frame.remove()
          }`)
          await until(
            `findConfig('[role=tab][aria-selected=true]').textContent.trim()==='${label}'`,
          )
          const labels = await run(
            `[...findConfig('[role=tablist]').querySelectorAll('button span')].map(e=>[e.textContent,e.clientWidth,e.scrollWidth])`,
          )
          assert.ok(
            labels.length === 2 && labels.every(([, w, sw]) => sw <= w + 1),
            JSON.stringify(labels),
          )
        }
      }
      await fill(input, path)
      await run("findConfig('[data-value=payload]').click()")
      assert.ok(await run(`!${input} && ${submit}.disabled`))
      await fill(yaml, payload)
      await run("findConfig('[data-value=path]').click()")
      assert.equal(await run(input + '.value'), path)
      if (mode === 'payload') {
        await run(
          "findConfig('[data-value=payload]').click();findConfig('input[type=checkbox]').click()",
        )
        assert.equal(await run(yaml + '.value'), payload)
      }
      assert.ok(
        await run(`(()=>{
        const box=findConfig('[role=tablist]').closest('.modal-box')
        return box.scrollWidth<=box.clientWidth
      })()`),
      )
      const before = h.mock.counters.reloads
      await h.setMockControl({ reloadError: 'Mock configuration rejected: ' + mode })
      await run(`${submit}.click();${submit}.click()`)
      await until(
        `document.body.innerText.includes('Mock configuration rejected: ${mode}') && !${submit}.disabled`,
      )
      assert.equal(h.mock.counters.reloads, before + 1)
      assert.equal(
        await run((mode === 'path' ? input : yaml) + '.value'),
        mode === 'path' ? path : payload,
      )
      await h.setMockControl({ reloadError: '' })
      await run(submit + '.click()')
      await until(
        "!document.querySelector('.modal-box') && document.body.innerText.includes('Configuration updated')",
      )
      assert.equal(h.mock.counters.reloads, before + 2)
      const request =
        mode === 'path' ? ['', { path, payload: '' }] : ['?force=true', { path: '', payload }]
      assert.deepEqual(await run('puts.slice(-2)'), [request, request])
      console.log(width, mode, 'draft, request, failure and recovery PASS')
    }
    await page.close()
  }
} finally {
  await h.close()
}
