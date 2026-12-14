#!/usr/bin/env node
// Large check of the painted figures: node scripts/landing-art/castsheet.mjs out.png
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)('playwright')
const here = path.dirname(fileURLToPath(import.meta.url))
const clientRoot = path.resolve(here, '..', '..')
const out = process.argv[2] || 'castsheet.png'
const types = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html' }
const server = http.createServer((req, res) => {
  const p = path.join(clientRoot, decodeURIComponent(req.url.split('?')[0]))
  if (!p.startsWith(clientRoot) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end() }
  res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(res)
})
await new Promise(r => server.listen(0, '127.0.0.1', r))
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1700, height: 900 }, deviceScaleFactor: 1 })
page.on('pageerror', e => console.error('[pageerror]', e.message))
page.on('console', m => console.log('[page]', m.text()))
await page.goto(`http://127.0.0.1:${server.address().port}/scripts/landing-art/shore.html`)
await page.evaluate(async () => {
  document.body.innerHTML = '<canvas id="c" width="1700" height="900" style="display:block"></canvas>'; document.body.style.margin = '0'
  const M = await import('/scripts/landing-art/cast-paint.js')
  const ctx = document.getElementById('c').getContext('2d')
  const g = ctx.createLinearGradient(0, 0, 0, 900); g.addColorStop(0, '#9fc3d8'); g.addColorStop(0.45, '#e9cfa6'); g.addColorStop(0.46, '#4e8aa0'); g.addColorStop(0.7, '#7fb0bd'); g.addColorStop(0.72, '#cdb58a'); g.addColorStop(1, '#bfa47a')
  ctx.fillStyle = g; ctx.fillRect(0, 0, 1700, 900)
  M.paintCastSheet(ctx)
})
await page.screenshot({ path: out })
console.log('wrote', out); await browser.close(); server.close()
