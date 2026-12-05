// 点开态检查：读 mobile-check.json，逐条在指定宽度下点开、截图、量尺寸。
// 用法：node scripts/mobile-states.mjs [--only=名称,名称]
import { spawn } from 'node:child_process'
import { readFileSync, mkdirSync } from 'node:fs'

const ROOT = new URL('..', import.meta.url).pathname
const OUT = ROOT + '.artifacts/mobile-states'
const PORT = 9351
const ORIGIN = 'http://localhost:5199'

const PAGES = {
  home: '/', auth: '/auth', publish: '/publish', messages: '/messages', profile: '/profile',
  favorites: '/favorites', feedback: '/feedback', search: '/search',
  detail: '/product/153', userhome: '/user/105',
  admin: '/admin', 'admin-products': '/admin/products', 'admin-orders': '/admin/orders',
  'admin-users': '/admin/users', 'admin-settings': '/admin/settings'
}

const only = process.argv.find(a => a.startsWith('--only='))
const wanted = only ? only.slice(7).split(',') : null
const states = JSON.parse(readFileSync(ROOT + 'mobile-check.json', 'utf8')).states
  .filter(s => !wanted || wanted.includes(s.name))

const sleep = ms => new Promise(r => setTimeout(r, ms))
const edge = spawn('/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', [
  '--headless=new', `--remote-debugging-port=${PORT}`, '--user-data-dir=/tmp/edge-states',
  '--window-size=390,844', 'about:blank'
], { stdio: 'ignore' })
await sleep(2500)

const list = async () => (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()
const target = (await list()).find(t => t.type === 'page')
const ws = new WebSocket(target.webSocketDebuggerUrl)
await new Promise(r => (ws.onopen = r))
let seq = 0
const pending = new Map()
ws.onmessage = e => {
  const m = JSON.parse(e.data)
  if (pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id) }
}
const cmd = (method, params = {}) => {
  const id = ++seq
  ws.send(JSON.stringify({ id, method, params }))
  return new Promise(r => pending.set(id, r))
}
const evalJS = async (expression, awaitPromise = false) => {
  const r = await cmd('Runtime.evaluate', { expression, returnByValue: true, awaitPromise })
  return r.result?.result?.value
}
const shoot = async (file) => {
  const r = await cmd('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true })
  if (!r.result?.data) throw new Error('截图失败')
  mkdirSync(file.slice(0, file.lastIndexOf('/')), { recursive: true })
  const { writeFileSync } = await import('node:fs')
  writeFileSync(file, Buffer.from(r.result.data, 'base64'))
}

await cmd('Page.enable')
await cmd('Runtime.enable')

const click = async (sel) => {
  const ok = await evalJS(`(() => {
    const s = ${JSON.stringify(sel)}
    if (s.startsWith('text=')) {
      const t = s.slice(5)
      const el = [...document.querySelectorAll('a,button,summary,li,span,div')]
        .find(n => n.offsetParent && n.textContent.trim().replace(/\\s+/g, '') === t.replace(/\\s+/g, '')
          && n.getBoundingClientRect().width < 320)
      if (!el) return false
      el.click(); return true
    }
    const el = document.querySelector(s)
    if (!el) return false
    el.click(); return true
  })()`)
  return ok === true
}

const measure = () => evalJS(`(() => {
  const small = [], taps = []
  const isOverlay = el => !!el.closest('.admin-sidebar, .drawer, .ai-panel, .popover, .menu-pop, [class*="overlay"], [class*="drawer"], [class*="panel"]')
  for (const el of document.querySelectorAll('body *')) {
    if (!el.offsetParent || el.getClientRects().length === 0) continue
    const cs = getComputedStyle(el)
    if (cs.visibility === 'hidden' || cs.opacity === '0') continue
    const r = el.getBoundingClientRect()
    if (!r.width || !r.height) continue
    const txt = (el.textContent || '').trim()
    const leaf = el.children.length === 0
    if (leaf && txt && parseFloat(cs.fontSize) < 12) {
      small.push({ fs: cs.fontSize, sel: el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\\s+/)[0] : ''), text: txt.slice(0, 14), overlay: isOverlay(el) })
    }
    const clickable = el.matches('a[href], button, select, [role="button"], input[type="checkbox"], input[type="radio"]')
    if (clickable && (r.width < 44 || r.height < 44) && !el.closest('a[href] button')) {
      taps.push({ w: Math.round(r.width), h: Math.round(r.height), sel: el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\\s+/)[0] : ''), text: txt.slice(0, 14), overlay: isOverlay(el) })
    }
  }
  const de = document.documentElement
  return { overflow: de.scrollWidth - de.clientWidth, small, taps }
})()`)

const login = async () => {
  await evalJS(`(async () => {
    const r = await fetch('/api/users/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ loginId: 'admin', password: '123456' }) })
    const j = await r.json()
    localStorage.setItem('token', j.token)
    localStorage.setItem('user', JSON.stringify(j.user || j))
    localStorage.setItem('campus_admin_theme', 'light')
  })()`, true)
}

await cmd('Page.navigate', { url: ORIGIN + '/auth' })
await sleep(2000)
await login()

const detail = []
for (const st of states) {
  const pages = Array.isArray(st.page) ? st.page : st.page ? [st.page] : Object.keys(PAGES)
  for (const page of pages) {
    for (const w of st.widths) {
      await cmd('Emulation.setDeviceMetricsOverride', { width: w, height: w >= 768 ? 1024 : 844, deviceScaleFactor: 2, mobile: w < 768 })
      await cmd('Page.navigate', { url: ORIGIN + PAGES[page] })
      await sleep(2600)
      let clicked = true
      for (const step of st.steps) {
        if (step.click) {
          clicked = await click(step.click)
          if (!clicked) break
        } else if (step.wait) await sleep(step.wait)
      }
      await sleep(700)
      const tag = `${st.name}-${page}-${w}`
      await shoot(`${OUT}/${st.name}/${page}-${w}.png`)
      const m = await measure()
      const small = m.small.filter(x => x.overlay).length || m.small.length
      const taps = m.taps.filter(x => x.overlay).length || m.taps.length
      const flag = !clicked ? '点不到' : (m.overflow > 0 ? `横溢出${m.overflow}` : (small || taps) ? `小字${small} · 小可点${taps}` : 'OK')
      console.log(`${st.name.padEnd(14)} ${page.padEnd(16)} ${String(w).padEnd(5)} ${flag}`)
      if (!clicked || small || taps) detail.push({ tag, flag, small: m.small, taps: m.taps })
    }
  }
}

if (detail.length) {
  console.log('\n--- 明细（最多 12 条问题项）---')
  for (const d of detail) {
    const items = [...d.small.map(x => `字${x.fs} ${x.sel}「${x.text}」`), ...d.taps.map(x => `点${x.w}x${x.h} ${x.sel}「${x.text}」`)].slice(0, 6)
    console.log(`${d.tag} ${d.flag} :: ${items.join(' | ')}`)
  }
}

ws.close()
edge.kill()
