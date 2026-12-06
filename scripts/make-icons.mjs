// Erzeugt die PNG-App-Icons aus einem SVG (einmalig, Ergebnis liegt in public/).
// Benötigt Playwright (Chromium): node scripts/make-icons.mjs
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright')

const art = (pad) => `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="100%" height="100%">
  <rect width="64" height="64" fill="#E3350D"/>
  <g transform="translate(32 32) scale(${pad}) translate(-32 -32) rotate(-8 32 32)">
    <rect x="17" y="8" width="30" height="45" rx="4" fill="#fff" stroke="#1c1c1e" stroke-width="3"/>
    <circle cx="32" cy="25" r="8" fill="#5ab3f0" stroke="#1c1c1e" stroke-width="3"/>
    <circle cx="29.5" cy="22.5" r="2.2" fill="#fff"/>
    <path d="M24 40h16M24 46h10" stroke="#1c1c1e" stroke-width="3" stroke-linecap="round"/>
  </g>
</svg>`

const targets = [
  ['public/apple-touch-icon.png', 180, 1],
  ['public/icon-192.png', 192, 1],
  ['public/icon-512.png', 512, 1],
  ['public/icon-maskable-512.png', 512, 0.78],
]

const browser = await chromium.launch()
const page = await browser.newPage({ deviceScaleFactor: 1 })
for (const [file, size, pad] of targets) {
  await page.setViewportSize({ width: size, height: size })
  await page.setContent(`<html><body style="margin:0">${art(pad)}</body></html>`)
  await page.screenshot({ path: file, clip: { x: 0, y: 0, width: size, height: size } })
  console.log('✓', file)
}
await browser.close()
