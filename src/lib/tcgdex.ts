// Schlanker Client für die TCGdex-REST-API (https://tcgdex.dev).
// Läuft im Browser und in Node (täglicher Job).

import type { Lang } from './types'

export const TCGDEX_API = 'https://api.tcgdex.net/v2'

export interface TcgCardBrief {
  id: string
  localId: string
  name: string
  image?: string
}

export interface TcgSetBrief {
  id: string
  name: string
  logo?: string
  symbol?: string
  cardCount: { total: number; official: number }
}

export interface TcgSet extends TcgSetBrief {
  cards: TcgCardBrief[]
  releaseDate?: string
  serie?: { id: string; name: string }
}

export interface TcgCmPricing {
  updated?: string
  unit?: string
  idProduct?: number
  [field: string]: number | string | null | undefined
}

export interface TcgTcpVariantPricing {
  productId?: number
  lowPrice?: number | null
  midPrice?: number | null
  highPrice?: number | null
  marketPrice?: number | null
  directLowPrice?: number | null
}

export interface TcgTcpPricing {
  updated?: string
  unit?: string
  [variant: string]: TcgTcpVariantPricing | string | undefined
}

export interface TcgPricing {
  cardmarket?: TcgCmPricing | null
  tcgplayer?: TcgTcpPricing | null
}

export interface TcgVariantDetailed {
  type: string
  subtype?: string | null
  size?: string | null
  stamp?: string[] | null
  variantId?: string
  pricing?: TcgPricing | null
}

export interface TcgCard extends TcgCardBrief {
  category?: string
  rarity?: string
  illustrator?: string
  set: { id: string; name: string; logo?: string; symbol?: string; cardCount?: { total: number; official: number } }
  variants?: { normal?: boolean; reverse?: boolean; holo?: boolean; firstEdition?: boolean; wPromo?: boolean }
  variants_detailed?: TcgVariantDetailed[]
  pricing?: TcgPricing | null
  updated?: string
  hp?: number
  types?: string[]
  stage?: string
  evolveFrom?: string
  description?: string
  regulationMark?: string
  trainerType?: string
  energyType?: string
}

export interface TcgSerie {
  id: string
  name: string
  sets: TcgSetBrief[]
}

type FetchFn = typeof fetch
let fetchImpl: FetchFn = (...args) => globalThis.fetch(...args)

/** Für Tests oder den Job (z. B. eigener User-Agent). */
export function setTcgdexFetch(fn: FetchFn): void {
  fetchImpl = fn
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** GET mit Wiederholung bei Netz-/Serverfehlern. 404 → null. */
async function get<T>(path: string, retries = 2): Promise<T | null> {
  let lastErr: unknown
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetchImpl(`${TCGDEX_API}${path}`, { headers: { Accept: 'application/json' } })
      if (res.status === 404) return null
      if (res.status === 429 || res.status >= 500) throw new Error(`TCGdex ${res.status} für ${path}`)
      if (!res.ok) throw Object.assign(new Error(`TCGdex ${res.status} für ${path}`), { fatal: true })
      return (await res.json()) as T
    } catch (e) {
      lastErr = e
      if ((e as { fatal?: boolean }).fatal) break
      if (attempt < retries) await sleep(400 * 2 ** attempt)
    }
  }
  throw lastErr
}

const enc = encodeURIComponent

export const tcgdex = {
  card: (lang: Lang, cardId: string) => get<TcgCard>(`/${lang}/cards/${enc(cardId)}`),
  cardBySet: (lang: Lang, setId: string, localId: string) =>
    get<TcgCard>(`/${lang}/sets/${enc(setId)}/${enc(localId)}`),
  set: (lang: Lang, setId: string) => get<TcgSet>(`/${lang}/sets/${enc(setId)}`),
  sets: async (lang: Lang) => (await get<TcgSetBrief[]>(`/${lang}/sets`)) ?? [],
  serie: (lang: Lang, serieId: string) => get<TcgSerie>(`/${lang}/series/${enc(serieId)}`),
  /** Filter siehe https://tcgdex.dev/rest/filtering-sorting-pagination */
  searchCards: async (lang: Lang, params: Record<string, string>) => {
    const qs = Object.entries(params)
      .map(([k, v]) => `${enc(k)}=${enc(v).replace(/%7C/gi, '|').replace(/%3A/gi, ':')}`)
      .join('&')
    return (await get<TcgCardBrief[]>(`/${lang}/cards?${qs}`)) ?? []
  },
}

/** Bild-URL: TCGdex liefert eine Basis-URL ohne Endung. */
export function cardImage(base: string | null | undefined, quality: 'low' | 'high' = 'low'): string | null {
  return base ? `${base}/${quality}.webp` : null
}

/** Karten-ID = `${setId}-${localId}` → Set-ID daraus ableiten. */
export function setIdFromCardId(cardId: string, localId: string): string {
  const suffix = `-${localId}`
  if (cardId.endsWith(suffix)) return cardId.slice(0, -suffix.length)
  const i = cardId.lastIndexOf('-')
  return i > 0 ? cardId.slice(0, i) : cardId
}

/** Serien, die nicht zum physischen Sammelkartenspiel gehören (TCG Pocket). */
export const EXCLUDED_SERIES = ['tcgp']
