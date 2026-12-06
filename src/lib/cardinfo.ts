// Darstellungshilfen: Seltenheits-Symbole, Typfarben, Zustandsstufen.

import type { Condition } from './types'
import { parseVariantKey } from './variants'

export interface RarityInfo {
  /** 0 = Promo, 1 = häufig … 5 = Secret/Special */
  tier: number
  symbol: string
}

/** Seltenheit (DE/EN/JP-Bezeichnungen von TCGdex) → Stufe und Symbol. */
export function rarityInfo(rarity: string | null | undefined): RarityInfo | null {
  if (!rarity) return null
  const r = rarity.toLowerCase()
  if (r.includes('promo')) return { tier: 0, symbol: 'P' }
  if (/besondere|special illustration|hyper|secret|versteckt|crown|couronne|shiny ultra|mega hyper/.test(r)) return { tier: 5, symbol: '★★★' }
  if (
    /double|doppel|ultra|illustration|radiant|strahlend|amazing|atemberaubend|ace spec|ass-klasse|full art|vollkunst|legend|prime|primus|shiny|vmax|vstar|lv\.x/.test(r) ||
    / v$/.test(r)
  )
    return { tier: 4, symbol: '★★' }
  if (/uncommon|ungewöhnlich|nicht so häufig|two diamond|deux diamant/.test(r)) return { tier: 2, symbol: '◆' }
  if (/common|häufig|one diamond|une diamant/.test(r)) return { tier: 1, symbol: '●' }
  if (/rare|selten|holo|diamond|diamant|star|étoile/.test(r)) return { tier: 3, symbol: '★' }
  return null
}

const TYPE_COLORS: Record<string, string> = {
  fire: '#f0803c',
  feuer: '#f0803c',
  water: '#4a90e2',
  wasser: '#4a90e2',
  grass: '#5bb55b',
  pflanze: '#5bb55b',
  lightning: '#f5c518',
  elektro: '#f5c518',
  psychic: '#a65fd6',
  psycho: '#a65fd6',
  fighting: '#c0703a',
  kampf: '#c0703a',
  darkness: '#55556a',
  unlicht: '#55556a',
  finsternis: '#55556a',
  metal: '#9aa4b0',
  metall: '#9aa4b0',
  dragon: '#c9a227',
  drache: '#c9a227',
  fairy: '#ea7fb8',
  fee: '#ea7fb8',
  colorless: '#b8b2a6',
  farblos: '#b8b2a6',
}

export function typeColor(type: string | null | undefined): string | null {
  if (!type) return null
  return TYPE_COLORS[type.toLowerCase()] ?? null
}

/** Zustand als Stufe 1–4 für die kleine Balkenanzeige. */
export function conditionLevel(c: Condition): number {
  switch (c) {
    case 'MT':
    case 'NM':
      return 4
    case 'EX':
      return 3
    case 'GD':
    case 'LP':
      return 2
    default:
      return 1
  }
}

/** Glänzt die Variante (Holo / Reverse)? → Holo-Effekt auf der Kachel. */
export function isFoil(variantKey: string): boolean {
  const { type } = parseVariantKey(variantKey)
  return type === 'holo' || type === 'reverse'
}
