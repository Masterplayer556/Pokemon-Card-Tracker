// Hell / Dunkel / System. Gespeichert pro Gerät (localStorage), angewendet über data-theme auf <html>.
// Das Inline-Skript in index.html setzt das Theme schon vor dem ersten Rendern (kein Aufblitzen).

import { signal } from '@preact/signals'

export type ThemePref = 'system' | 'light' | 'dark'

const KEY = 'ct:theme'
const media = window.matchMedia('(prefers-color-scheme: dark)')

function readPref(): ThemePref {
  const v = localStorage.getItem(KEY)
  return v === 'light' || v === 'dark' ? v : 'system'
}

export const themePref = signal<ThemePref>(readPref())
export const isDark = signal<boolean>(false)

export function applyTheme(): void {
  const dark = themePref.value === 'dark' || (themePref.value === 'system' && media.matches)
  isDark.value = dark
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  const meta = document.querySelector('meta[name="theme-color"]')
  meta?.setAttribute('content', dark ? '#c8300c' : '#ea4419')
}

export function setThemePref(p: ThemePref): void {
  themePref.value = p
  if (p === 'system') localStorage.removeItem(KEY)
  else localStorage.setItem(KEY, p)
  applyTheme()
}

media.addEventListener('change', applyTheme)
applyTheme()
