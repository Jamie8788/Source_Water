#!/usr/bin/env node
/**
 * Bakes the landing-page background layers with headless Chromium.
 *
 *   node scripts/landing-art/bake.mjs shore [--scale 2] [--quality 0.86]
 *
 * Output: client/public/landing/<scene>/{far,water,land,fg}.webp plus a
 * 1600×900 preview.png for checking. Deterministic (seeded), no network.
 */
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
// playwright is pre-installed globally in the dev container (CommonJS)
const { chromium } = createRequire(import.meta.url)('playwright')

const here = path.dirname(fileURLToPath(import.meta.url))
const clientRoot = path.resolve(here, '..', '..')
const scene = process.argv[2] || 'shore'
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? Number(process.argv[i + 1]) : d }
const S = arg('--scale', 2), quality = arg('--quality', 0.86)

const types = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html' }
const server = http.createServer((req, res) => {
  const p = path.join(clientRoot, decodeURIComponent(req.url.split('?')[0]))
  if (!p.startsWith(clientRoot) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end() }
  res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' })
  fs.createReadStream(p).pipe(res)
})
await new Promise(r => server.listen(0, '127.0.0.1', r))
const port = server.address().port

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } })
page.on('console', m => console.log('[page]', m.text()))
page.on('pageerror', e => console.error('[pageerror]', e.message))
await page.goto(`http://127.0.0.1:${port}/scripts/landing-art/${scene}.html`)
const t0 = Date.now()
const out = await page.evaluate(async ({ S, quality }) => {
  const mod = await import(`/scripts/landing-art/${document.body.dataset.scene}-paint.js`)
  return mod[document.body.dataset.entry]({ S, quality })
}, { S, quality })
console.log(`painted in ${((Date.now() - t0) / 1000).toFixed(1)}s`)

const dir = path.join(clientRoot, 'public', 'landing', scene)
fs.mkdirSync(dir, { recursive: true })
const save = (name, dataUrl) => {
  const b = Buffer.from(dataUrl.split(',')[1], 'base64')
  fs.writeFileSync(path.join(dir, name), b)
  console.log(`  ${name}  ${(b.length / 1024).toFixed(0)} KB`)
}
for (const [k, v] of Object.entries(out.layers)) save(`${k}.webp`, v)
save('preview.png', out.preview)
await browser.close()
server.close()
