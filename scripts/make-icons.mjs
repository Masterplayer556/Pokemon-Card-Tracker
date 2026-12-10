// Erzeugt App-Icons, Favicon und Login-Logo aus scripts/icon-art.mjs (Ergebnis liegt in public/).
// Benötigt Playwright (Chromium): npm run icons
import { writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { faviconSvg, iconSvg, logoSvg } from './icon-art.mjs'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright')

writeFileSync('public/favicon.svg', faviconSvg() + '\n')
writeFileSync('public/logo.svg', logoSvg() + '\n')
console.log('✓ public/favicon.svg, public/logo.svg')

// [Datei, Grösse, Motiv-Skalierung]; maskierbar: Motiv in der sicheren Zone (80 %-Kreis)
const targets = [
  ['public/apple-touch-icon.png', 180, 1],
  ['public/icon-192.png', 192, 1],
  ['public/icon-512.png', 512, 1],
  ['public/icon-maskable-512.png', 512, 0.8],
]

const browser = await chromium.launch()
const page = await browser.newPage({ deviceScaleFactor: 1 })
for (const [file, size, scale] of targets) {
  await page.setViewportSize({ width: size, height: size })
  await page.setContent(`<html><body style="margin:0">${iconSvg({ size, scale })}</body></html>`)
  await page.screenshot({ path: file, clip: { x: 0, y: 0, width: size, height: size } })
  console.log('✓', file)
}
await browser.close()
