#!/usr/bin/env node
/**
 * Pose sheet: renders every figure pose with assorted looks (plus their
 * shadows) to a PNG so the rig can be checked by eye before it goes in a scene.
 *   node scripts/landing-art/sheet.mjs out.png
 */
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)('playwright')

const here = path.dirname(fileURLToPath(import.meta.url))
const clientRoot = path.resolve(here, '..', '..')
const out = process.argv[2] || 'sheet.png'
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
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1 })
page.on('pageerror', e => console.error('[pageerror]', e.message))
page.on('console', m => console.log('[page]', m.text()))
await page.setContent('<!doctype html><body style="margin:0;background:#d8c39b"><canvas id="c" width="1600" height="1000"></canvas></body>')
await page.goto(`http://127.0.0.1:${port}/scripts/landing-art/shore.html`)
await page.evaluate(async () => {
  document.body.innerHTML = '<canvas id="c" width="1600" height="1000" style="display:block"></canvas>'
  document.body.style.margin = '0'
  const F = await import('/src/pages/landing2/figure.js')
  const PR = await import('/src/pages/landing2/props.js').catch(() => null)
  const c = document.getElementById('c'), ctx = c.getContext('2d')
  ctx.fillStyle = '#d6c198'; ctx.fillRect(0, 0, 1600, 1000)
  ctx.fillStyle = '#3f7f94'; ctx.fillRect(0, 0, 1600, 120)
  const poses = Object.keys(F.POSES)
  const looks = [
    { skin: F.SKIN[1], hair: F.HAIR[0], hairStyle: 'short', top: F.TOPS[0], pants: F.PANTS[0] },
    { skin: F.SKIN[4], hair: F.HAIR[1], hairStyle: 'curly', top: F.TOPS[3], pants: F.PANTS[2], vest: F.HIVIS[0] },
    { skin: F.SKIN[2], hair: F.HAIR[3], hairStyle: 'ponytail', top: F.TOPS[6], pants: F.PANTS[1], hat: 'cap', hatColor: '#334' },
    { skin: F.SKIN[0], hair: F.HAIR[6], hairStyle: 'short', top: F.TOPS[8], pants: F.PANTS[4], hat: 'sun', glasses: true, beard: true },
    { skin: F.SKIN[5], hair: F.HAIR[0], hairStyle: 'bun', top: F.TOPS[10], pants: F.PANTS[3], waders: F.WADERS[0] },
    { skin: F.SKIN[3], hair: F.HAIR[2], hairStyle: 'long', top: F.TOPS[4], pants: F.PANTS[5], hat: 'toque' },
    { skin: F.SKIN[1], hair: F.HAIR[4], hairStyle: 'short', top: F.TOPS[2], pants: F.PANTS[6], sleeves: 'short' },
    { skin: F.SKIN[6], hair: F.HAIR[0], hairStyle: 'bald', top: F.TOPS[11], pants: F.PANTS[0], waders: F.WADERS[1], vest: F.HIVIS[1] },
  ]
  const H = 150
  poses.forEach((pose, i) => {
    const col = i % 6, row = Math.floor(i / 6)
    const x = 140 + col * 260, y = 330 + row * 300
    const look = looks[i % looks.length]
    const spec = { x, y, h: H, face: i % 2 ? -1 : 1, pose, look }
    ctx.save(); F.drawFigure(ctx, spec, 'shadow'); ctx.restore()
    F.drawFigure(ctx, spec, 'full')
    ctx.fillStyle = '#222'; ctx.font = '14px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(pose, x, y + 24)
  })
  // walking cycle
  for (let k = 0; k < 6; k++) {
    const spec = { x: 140 + k * 120, y: 960, h: 110, face: 1, pose: F.walkPose(k / 6 * Math.PI * 2), look: looks[k % looks.length] }
    F.drawFigure(ctx, spec, 'shadow'); F.drawFigure(ctx, spec, 'full')
  }
  // reflection demo
  const spec = { x: 1200, y: 960, h: 110, face: -1, pose: 'stand', look: looks[2] }
  ctx.save(); ctx.globalAlpha = 0.6; F.drawFigure(ctx, spec, 'reflect'); ctx.restore(); F.drawFigure(ctx, spec, 'full')
})
await page.screenshot({ path: out, clip: { x: 0, y: 0, width: 1600, height: 1000 } })
console.log('wrote', out)
await browser.close(); server.close()
