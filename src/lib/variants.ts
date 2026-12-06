// Varianten einer Karte und ihre Rohpreise aus TCGdex ableiten.
//
// Variantenschlüssel (stabil, sprachunabhängig):
//   typ | subtyp | stempel(+stempel) | grösse      (leere Teile am Ende entfallen)
//   z. B. "holo|unlimited", "holo|shadowless|1st-edition", "normal||1st-edition", "reverse"
// Der Schlüssel '' steht für "Karte allgemein" (Preis ohne Variantenzuordnung).

import type { PriceFields, VariantOption } from './types'
import type { TcgCard, TcgCmPricing, TcgPricing, TcgTcpPricing, TcgTcpVariantPricing, TcgVariantDetailed } from './tcgdex'

// Deutsche (lokalisierte) TCGdex-Werte auf die englischen IDs abbilden.
const NORMALIZE: Record<string, string> = {
  normal: 'normal',
  holo: 'holo',
  reverse: 'reverse',
  'reverse holo': 'reverse',
  unbegrenzt: 'unlimited',
  schattenlos: 'shadowless',
  'schattenlose rote wange': 'shadowless-red-cheek',
  'copyright 1999-2000': '1999-2000-copyright',
  '1. auflage': '1st-edition',
  '1. edition': '1st-edition',
  'poketour 1999': 'poketour-99',
  standard: 'standard',
}

function norm(s: string | null | undefined): string {
  if (!s) return ''
  const t = s.trim().toLowerCase()
  return NORMALIZE[t] ?? t.replace(/\s+/g, '-')
}

export function variantKey(v: Pick<TcgVariantDetailed, 'type' | 'subtype' | 'stamp' | 'size'>): string {
  const type = norm(v.type) || 'normal'
  const subtype = norm(v.subtype)
  const stamps = (v.stamp ?? []).map(norm).filter(Boolean).sort().join('+')
  const size = norm(v.size)
  const parts = [type, subtype, stamps, size && size !== 'standard' ? size : '']
  while (parts.length > 1 && parts[parts.length - 1] === '') parts.pop()
  return parts.join('|')
}

export function parseVariantKey(key: string): { type: string; subtype: string; stamps: string[]; size: string } {
  const [type = '', subtype = '', stamps = '', size = ''] = key.split('|')
  return { type, subtype, stamps: stamps ? stamps.split('+') : [], size }
}

const TYPE_LABEL: Record<string, string> = { normal: 'Normal', holo: 'Holo', reverse: 'Reverse Holo' }
const SUBTYPE_LABEL: Record<string, string> = {
  unlimited: 'Unlimited',
  shadowless: 'Shadowless',
  'shadowless-red-cheek': 'Shadowless, rote Wange',
  '1999-2000-copyright': '© 1999–2000',
}
const STAMP_LABEL: Record<string, string> = {
  '1st-edition': '1. Edition',
  'poketour-99': 'PokéTour 1999',
  'w-promo': 'W-Promo',
}
const SIZE_LABEL: Record<string, string> = { jumbo: 'Jumbo' }

function humanize(s: string): string {
  const t = s.replace(/-/g, ' ')
  return t.charAt(0).toUpperCase() + t.slice(1)
}

export function variantLabel(key: string): string {
  if (!key) return 'Standard'
  const { type, subtype, stamps, size } = parseVariantKey(key)
  const parts = [
    TYPE_LABEL[type] ?? humanize(type),
    ...stamps.map((s) => STAMP_LABEL[s] ?? humanize(s)),
    subtype ? (SUBTYPE_LABEL[subtype] ?? humanize(subtype)) : '',
    size ? (SIZE_LABEL[size] ?? humanize(size)) : '',
  ].filter(Boolean)
  return parts.join(' · ')
}

/** Grobe Klasse für Filter in der Sammlung. */
export function variantClass(key: string): 'normal' | 'holo' | 'reverse' | 'first' | 'other' {
  const { type, stamps } = parseVariantKey(key)
  if (stamps.includes('1st-edition')) return 'first'
  if (type === 'normal' || type === 'holo' || type === 'reverse') return type
  return 'other'
}

/** Varianten, die für eine Karte zur Auswahl stehen. */
export function extractVariants(card: Pick<TcgCard, 'variants' | 'variants_detailed'>): VariantOption[] {
  const keys: string[] = []
  const push = (k: string) => {
    if (!keys.includes(k)) keys.push(k)
  }
  if (card.variants_detailed?.length) {
    for (const v of card.variants_detailed) push(variantKey(v))
  } else if (card.variants) {
    const v = card.variants
    if (v.normal) push('normal')
    if (v.holo) push('holo')
    if (v.reverse) push('reverse')
    if (v.firstEdition) push(v.holo && !v.normal ? 'holo||1st-edition' : 'normal||1st-edition')
    if (v.wPromo) push('normal||w-promo')
  }
  if (keys.length === 0) push('normal')
  return keys.map((key) => ({ key, label: variantLabel(key) }))
}

/** Generische Varianten, falls die Karte keine Daten hat. */
export const GENERIC_VARIANTS: VariantOption[] = ['normal', 'holo', 'reverse', 'normal||1st-edition', 'holo||1st-edition'].map(
  (key) => ({ key, label: variantLabel(key) }),
)

const pos = (x: unknown): number | null => (typeof x === 'number' && Number.isFinite(x) && x > 0 ? x : null)

const EMPTY: PriceFields = {
  cm_trend: null,
  cm_avg: null,
  cm_low: null,
  cm_avg1: null,
  cm_avg7: null,
  cm_avg30: null,
  tcp_market: null,
  tcp_low: null,
  tcp_mid: null,
  tcp_high: null,
  cm_updated: null,
  tcp_updated: null,
}

/** Cardmarket-Felder: "-holo" = Foil-Preis, gilt bei TCGdex für Reverse Holo. */
function pickCm(cm: TcgCmPricing | null | undefined, type: string): Partial<PriceFields> | null {
  if (!cm) return null
  const sfx = type === 'reverse' ? '-holo' : ''
  const f = {
    cm_trend: pos(cm[`trend${sfx}`]),
    cm_avg: pos(cm[`avg${sfx}`]),
    cm_low: pos(cm[`low${sfx}`]),
    cm_avg1: pos(cm[`avg1${sfx}`]),
    cm_avg7: pos(cm[`avg7${sfx}`]),
    cm_avg30: pos(cm[`avg30${sfx}`]),
  }
  if (Object.values(f).every((v) => v === null)) return null
  return { ...f, cm_updated: typeof cm.updated === 'string' ? cm.updated : null }
}

const TCP_KEYS: Record<string, string[]> = {
  reverse: ['reverse-holofoil', 'reverse', 'reverseHolofoil'],
  holo: ['holofoil', 'holo', 'unlimited-holofoil', 'unlimitedHolofoil'],
  'holo-1st': ['1st-edition-holofoil', '1stEditionHolofoil'],
  normal: ['normal', 'unlimited', 'unlimited-normal'],
  'normal-1st': ['1st-edition', '1st-edition-normal', '1stEditionNormal', '1stEdition'],
}

function tcpVariant(tcp: TcgTcpPricing, keys: string[]): TcgTcpVariantPricing | null {
  for (const k of keys) {
    const v = tcp[k]
    if (v && typeof v === 'object') return v
  }
  return null
}

function pickTcp(tcp: TcgTcpPricing | null | undefined, type: string, stamps: string[], anyKey = false): Partial<PriceFields> | null {
  if (!tcp) return null
  const first = stamps.includes('1st-edition')
  const group = first ? `${type}-1st` : type
  let v = tcpVariant(tcp, TCP_KEYS[group] ?? [])
  if (!v && anyKey) {
    v = tcpVariant(tcp, [...TCP_KEYS.normal, ...TCP_KEYS.holo, ...TCP_KEYS.reverse, ...TCP_KEYS['holo-1st'], ...TCP_KEYS['normal-1st']])
  }
  if (!v) return null
  const f = {
    tcp_market: pos(v.marketPrice) ?? pos(v.midPrice),
    tcp_low: pos(v.lowPrice),
    tcp_mid: pos(v.midPrice),
    tcp_high: pos(v.highPrice),
  }
  if (Object.values(f).every((x) => x === null)) return null
  return { ...f, tcp_updated: typeof tcp.updated === 'string' ? tcp.updated : null }
}

export interface VariantPrice extends PriceFields {
  variant: string
  /** true = Preis gilt genau für diese Variante */
  specific: boolean
}

function combine(cm: Partial<PriceFields> | null, tcp: Partial<PriceFields> | null): PriceFields | null {
  if (!cm && !tcp) return null
  return { ...EMPTY, ...(cm ?? {}), ...(tcp ?? {}) }
}

/** Pro Variante (und '' für die Karte allgemein) die Rohpreise bestimmen. */
export function extractPrices(card: Pick<TcgCard, 'variants' | 'variants_detailed' | 'pricing'>): VariantPrice[] {
  const general: TcgPricing = card.pricing ?? {}
  const out: VariantPrice[] = []
  const options = extractVariants(card)

  // Karte allgemein
  const generalType = card.variants?.normal === false && card.variants?.holo ? 'holo' : 'normal'
  const g = combine(pickCm(general.cardmarket, generalType), pickTcp(general.tcgplayer, generalType, [], true))
  if (g) out.push({ variant: '', specific: false, ...g })

  const detailed = new Map<string, TcgVariantDetailed>()
  for (const v of card.variants_detailed ?? []) {
    const k = variantKey(v)
    if (!detailed.has(k)) detailed.set(k, v)
  }

  for (const opt of options) {
    const { type, stamps } = parseVariantKey(opt.key)
    const d = detailed.get(opt.key)
    let fields: PriceFields | null = null
    let specific = false
    if (d?.pricing) {
      fields = combine(pickCm(d.pricing.cardmarket, type), pickTcp(d.pricing.tcgplayer, type, stamps))
      specific = fields !== null
    }
    if (!fields) {
      // Kein eigener Preis: allgemeiner Kartenpreis passend zum Typ.
      fields = combine(pickCm(general.cardmarket, type), pickTcp(general.tcgplayer, type, stamps))
      // Hat die Karte nur eine Variante, gehört der allgemeine Preis genau zu ihr.
      specific = fields !== null && options.length === 1
    }
    if (fields) out.push({ variant: opt.key, specific, ...fields })
  }
  return out
}
