// Kartensuche und Karten-Auflösung über TCGdex.
//
// Erfassen-Ablauf (auch für den Kamera-Scan in Version 2):
//   CardRef {lang, setId, localId}  →  resolveByRef()  →  ResolvedCard  →  Bestätigen → Speichern
// Ein Scanner muss später nur einen CardRef liefern, der Rest bleibt gleich.

import { localIdCandidates, parseQuery, sameLocalId } from './cardnumber'
import { EXCLUDED_SERIES, setIdFromCardId, tcgdex, type TcgCard, type TcgSetBrief } from './tcgdex'
import type { CardRow, Lang, Market, PriceRow, VariantOption } from './types'
import { marketOf } from './types'
import { extractPrices, extractVariants, type VariantPrice } from './variants'

export interface SetInfo {
  id: string
  name: string
  logo: string | null
  symbol: string | null
  official: number
  total: number
}

const SET_CACHE_MS = 24 * 60 * 60 * 1000
const setIndexMemo = new Map<Lang, Promise<SetInfo[]>>()

function storage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null
  } catch {
    return null
  }
}

async function loadSetIndex(lang: Lang): Promise<SetInfo[]> {
  const ls = storage()
  const cacheKey = `ct:setindex:${lang}`
  const cached = ls?.getItem(cacheKey)
  if (cached) {
    try {
      const { at, sets } = JSON.parse(cached) as { at: number; sets: SetInfo[] }
      if (Date.now() - at < SET_CACHE_MS && sets.length) return sets
    } catch {
      /* ignorieren */
    }
  }
  const [briefs, excluded] = await Promise.all([
    tcgdex.sets(lang),
    Promise.all(EXCLUDED_SERIES.map((s) => tcgdex.serie(lang, s).catch(() => null))),
  ])
  const skip = new Set(excluded.flatMap((s) => s?.sets.map((x) => x.id) ?? []))
  const sets = briefs.filter((b) => !skip.has(b.id)).map(toSetInfo)
  ls?.setItem(cacheKey, JSON.stringify({ at: Date.now(), sets }))
  return sets
}

function toSetInfo(b: TcgSetBrief): SetInfo {
  return {
    id: b.id,
    name: b.name,
    logo: b.logo ?? null,
    symbol: b.symbol ?? null,
    official: b.cardCount?.official ?? 0,
    total: b.cardCount?.total ?? 0,
  }
}

/** Alle Sets einer Sprache (ohne TCG Pocket), älteste zuerst. */
export function getSetIndex(lang: Lang): Promise<SetInfo[]> {
  let p = setIndexMemo.get(lang)
  if (!p) {
    p = loadSetIndex(lang).catch((e) => {
      setIndexMemo.delete(lang)
      throw e
    })
    setIndexMemo.set(lang, p)
  }
  return p
}

export interface SearchHit {
  id: string
  localId: string
  name: string
  image: string | null
  setId: string
  setName: string
  official: number
  total: number
  lang: Lang
}

/** Suche nach Name und/oder Nummer: "Glurak", "4/102", "Glurak 4/102", "TG01". */
export async function searchCards(lang: Lang, query: string, limit = 300): Promise<SearchHit[]> {
  const q = parseQuery(query)
  if (!q.name && !q.number) return []
  const params: Record<string, string> = {}
  if (q.name) params.name = q.name
  if (q.number) {
    const c = localIdCandidates(q.number)
    // Hinweis: "eq:" mit genau einem Wert liefert bei TCGdex nichts, mit "|" funktioniert es.
    params.localId = `eq:${(c.length > 1 ? c : [c[0], c[0]]).join('|')}`
  }
  const [briefs, sets] = await Promise.all([tcgdex.searchCards(lang, params), getSetIndex(lang)])
  const setMap = new Map(sets.map((s) => [s.id, s]))
  const hits: SearchHit[] = []
  for (const b of briefs) {
    const setId = setIdFromCardId(b.id, b.localId)
    const set = setMap.get(setId)
    if (!set) continue
    if (q.number && !sameLocalId(b.localId, q.number)) continue
    if (q.total && set.official !== q.total && set.total !== q.total) continue
    hits.push({
      id: b.id,
      localId: b.localId,
      name: b.name,
      image: b.image ?? null,
      setId,
      setName: set.name,
      official: set.official,
      total: set.total,
      lang,
    })
  }
  // DE hat oft keine Bilder → EN-Bild derselben Karte
  const noImage = hits.filter((h) => !h.image)
  if (lang === 'de' && noImage.length) {
    const images = new Map<string, string>()
    for (let i = 0; i < noImage.length; i += 40) {
      const ids = noImage.slice(i, i + 40).map((h) => h.id)
      const en = await tcgdex.searchCards('en', { id: `eq:${(ids.length > 1 ? ids : [ids[0], ids[0]]).join('|')}` }).catch(() => [])
      for (const b of en) if (b.image) images.set(b.id, b.image)
    }
    for (const h of noImage) h.image = images.get(h.id) ?? null
  }
  // Neuste Sets zuerst (TCGdex sortiert nach Erscheinungsdatum aufsteigend).
  return hits.reverse().slice(0, limit)
}

/** Was ein Scanner (Version 2) oder die Schnellerfassung liefert. */
export interface CardRef {
  lang: Lang
  setId: string
  localId: string
}

export interface ResolvedCard {
  cardId: string
  lang: Lang
  market: Market
  setId: string
  localId: string
  name: string
  rarity: string | null
  image: string | null
  imageLang: Lang | null
  setName: string
  setOfficial: number | null
  setTotal: number | null
  setLogo: string | null
  variants: VariantOption[]
  prices: VariantPrice[]
}

async function build(lang: Lang, card: TcgCard): Promise<ResolvedCard> {
  const market = marketOf(lang)
  let priceCard = card
  let en: TcgCard | null = null
  // DE: Varianten und Preise von der EN-Fassung (gleiches Cardmarket-Produkt, stabile Schlüssel).
  if (lang === 'de') {
    en = await tcgdex.card('en', card.id).catch(() => null)
    if (en) priceCard = en
  }
  const image = card.image ?? en?.image ?? null
  return {
    cardId: card.id,
    lang,
    market,
    setId: card.set?.id ?? setIdFromCardId(card.id, card.localId),
    localId: String(card.localId),
    name: card.name,
    rarity: card.rarity ?? null,
    image,
    imageLang: card.image ? lang : en?.image ? 'en' : null,
    setName: card.set?.name ?? '',
    setOfficial: card.set?.cardCount?.official ?? null,
    setTotal: card.set?.cardCount?.total ?? null,
    setLogo: card.set?.logo ?? null,
    variants: extractVariants(priceCard),
    prices: extractPrices(priceCard),
  }
}

export async function resolveById(lang: Lang, cardId: string): Promise<ResolvedCard | null> {
  const card = await tcgdex.card(lang, cardId)
  return card ? build(lang, card) : null
}

export async function resolveByRef(ref: CardRef): Promise<ResolvedCard | null> {
  for (const localId of localIdCandidates(ref.localId)) {
    const card = await tcgdex.cardBySet(ref.lang, ref.setId, localId)
    if (card) return build(ref.lang, card)
  }
  return null
}

export function toCardRow(rc: ResolvedCard): CardRow {
  return {
    card_id: rc.cardId,
    lang: rc.lang,
    set_id: rc.setId,
    local_id: rc.localId,
    name: rc.name,
    rarity: rc.rarity,
    image: rc.image,
    image_lang: rc.imageLang,
    variants: rc.variants,
  }
}

/**
 * Zeilen für die Tabelle ct_prices. Nur echte Tabellenspalten übernehmen: Preise aus der
 * View ct_my_prices tragen zusätzlich day_7d, cm_trend_7d … – die würde PostgREST beim
 * Upsert ablehnen ("column not found").
 */
export function toPriceRows(rc: Pick<ResolvedCard, 'cardId' | 'market' | 'setId' | 'prices'>, fetchedAt = new Date().toISOString()): PriceRow[] {
  return rc.prices.map((p) => ({
    card_id: rc.cardId,
    market: rc.market,
    set_id: rc.setId,
    variant: p.variant,
    specific: p.specific,
    cm_trend: p.cm_trend,
    cm_avg: p.cm_avg,
    cm_low: p.cm_low,
    cm_avg1: p.cm_avg1,
    cm_avg7: p.cm_avg7,
    cm_avg30: p.cm_avg30,
    tcp_market: p.tcp_market,
    tcp_low: p.tcp_low,
    tcp_mid: p.tcp_mid,
    tcp_high: p.tcp_high,
    cm_updated: p.cm_updated,
    tcp_updated: p.tcp_updated,
    fetched_at: fetchedAt,
  }))
}
