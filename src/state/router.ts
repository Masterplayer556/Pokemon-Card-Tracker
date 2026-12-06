// Hash-Router (funktioniert auf GitHub Pages ohne Server-Umleitungen).

import { signal } from '@preact/signals'
import type { Lang, Market } from '../lib/types'
import { isLang } from '../lib/types'

export type Route =
  | { name: 'overview' }
  | { name: 'collection' }
  | { name: 'card'; lang: Lang; cardId: string }
  | { name: 'sets' }
  | { name: 'set'; market: Market; setId: string }
  | { name: 'add'; mode: 'search' | 'quick' }
  | { name: 'settings' }

export type Tab = 'overview' | 'collection' | 'sets' | 'add' | 'settings'

export function parseHash(hash: string): Route {
  const path = hash.replace(/^#/, '')
  let parts: string[]
  try {
    parts = path.split('/').filter(Boolean).map(decodeURIComponent)
  } catch {
    return { name: 'overview' } // kaputtes %-Encoding (z. B. abgeschnittener Link) → Übersicht statt weisser Seite
  }
  switch (parts[0]) {
    case 'sammlung':
      return { name: 'collection' }
    case 'karte':
      if (isLang(parts[1]) && parts[2]) return { name: 'card', lang: parts[1], cardId: parts[2] }
      return { name: 'collection' }
    case 'sets':
      return { name: 'sets' }
    case 'set':
      if (parts[1] && parts[2]) return { name: 'set', market: parts[1] as Market, setId: parts[2] }
      return { name: 'sets' }
    case 'neu':
      return { name: 'add', mode: parts[1] === 'schnell' ? 'quick' : 'search' }
    case 'einstellungen':
      return { name: 'settings' }
    default:
      return { name: 'overview' }
  }
}

export function tabOf(r: Route): Tab {
  switch (r.name) {
    case 'collection':
    case 'card':
      return 'collection'
    case 'sets':
    case 'set':
      return 'sets'
    case 'add':
      return 'add'
    case 'settings':
      return 'settings'
    default:
      return 'overview'
  }
}

export const paths = {
  overview: () => '#/',
  collection: () => '#/sammlung',
  card: (lang: Lang, cardId: string) => `#/karte/${lang}/${encodeURIComponent(cardId)}`,
  sets: () => '#/sets',
  set: (market: Market, setId: string) => `#/set/${market}/${encodeURIComponent(setId)}`,
  add: (mode: 'search' | 'quick' = 'search') => (mode === 'quick' ? '#/neu/schnell' : '#/neu'),
  settings: () => '#/einstellungen',
}

/** Nur echte App-Routen ("#/…"); Supabase-Tokens im Hash (Passwort-Reset) ignorieren. */
const isAppHash = (h: string) => h === '' || h === '#' || h.startsWith('#/')

export const route = signal<Route>(parseHash(isAppHash(location.hash) ? location.hash : ''))

const scrollPositions = new Map<string, number>()
let currentKey = location.hash
let depth = 0

window.addEventListener('hashchange', () => {
  if (!isAppHash(location.hash)) return
  scrollPositions.set(currentKey, window.scrollY)
  currentKey = location.hash
  route.value = parseHash(location.hash)
  const y = scrollPositions.get(currentKey) ?? 0
  // nach dem Rendern wiederherstellen
  requestAnimationFrame(() => requestAnimationFrame(() => window.scrollTo(0, y)))
})

export function go(path: string): void {
  if (location.hash === path) return
  depth++
  scrollPositions.delete(path)
  location.hash = path
}

/** Zurück in der App-Historie, sonst zur Ersatzseite. */
export function back(fallback: string): void {
  if (depth > 0) {
    depth--
    history.back()
  } else {
    location.replace(fallback)
  }
}
