// Set-Fortschritt berechnen (gemeinsam für Sets-Liste und Set-Detail).
// DE und EN eines Sets zählen zusammen (gleiche Set-ID bei TCGdex), JP/CN sind eigene Sets.

import { isMainSetNumber, mainNumberPrefix } from '../lib/cardnumber'
import { cheapestEur } from '../lib/pricing'
import type { Fx, ItemRow, Lang, Market, PriceRow, SetCard, SetRow } from '../lib/types'
import { marketOf } from '../lib/types'

export interface SetGroup {
  key: string
  setId: string
  market: Market
  displayLang: Lang
  langs: Lang[]
  set: SetRow | undefined
  logo: string | null
  symbol: string | null
  official: number | null
  total: number | null
  /** Karten-ID → Anzahl Exemplare im Besitz */
  owned: Map<string, number>
  /** Karten-ID → Sprache, in der ich die Karte besitze (Anzeigesprache bevorzugt) */
  ownedLang: Map<string, Lang>
  cards: SetCard[] | null
  mainCount: number | null
  ownedMain: number
  ownedExtra: number
  missing: SetCard[]
  /** Kosten (EUR, NM, günstigste Variante) für die fehlenden Karten des Hauptsets */
  costEur: number
  missingWithoutPrice: number
  releaseDate: string
}

export function buildSetGroups(p: {
  items: ItemRow[]
  sets: Map<string, SetRow>
  cardLocalIds: Map<string, string>
  setCards: Map<string, SetCard[]> | null
  setPrices: Map<string, PriceRow[]> | null
  fx: Fx
  langFactors: Record<Lang, number>
}): SetGroup[] {
  const groups = new Map<
    string,
    { setId: string; market: Market; langs: Set<Lang>; owned: Map<string, number>; ownedLangs: Map<string, Set<Lang>> }
  >()
  for (const it of p.items) {
    const market = marketOf(it.lang)
    const key = `${it.set_id}|${market}`
    let g = groups.get(key)
    if (!g) {
      g = { setId: it.set_id, market, langs: new Set(), owned: new Map(), ownedLangs: new Map() }
      groups.set(key, g)
    }
    g.langs.add(it.lang)
    if (!it.sale_date) {
      g.owned.set(it.card_id, (g.owned.get(it.card_id) ?? 0) + 1)
      if (!g.ownedLangs.has(it.card_id)) g.ownedLangs.set(it.card_id, new Set())
      g.ownedLangs.get(it.card_id)!.add(it.lang)
    }
  }

  const out: SetGroup[] = []
  for (const [key, g] of groups) {
    const langs = [...g.langs]
    const displayLang: Lang = g.langs.has('de') ? 'de' : g.langs.has('en') ? 'en' : langs[0]
    const set = p.sets.get(`${g.setId}|${displayLang}`) ?? p.sets.get(`${g.setId}|en`) ?? p.sets.get(`${g.setId}|${langs[0]}`)
    const official = set?.official ?? null
    const total = set?.total ?? null
    const cards = mergedCards(p.setCards, g.setId, displayLang, g.market)

    let ownedMain = 0
    let ownedExtra = 0
    const missing: SetCard[] = []
    let mainCount: number | null = null
    if (cards) {
      const prefix = mainNumberPrefix(cards.map((c) => c.localId))
      const main = cards.filter((c) => isMainSetNumber(c.localId, official, prefix))
      // official 0 heisst "unbekannt" (TCGdex, z. B. Mega-Evolution-Promos) – wie in isMainSetNumber
      mainCount = official || main.length || null
      const mainIds = new Set(main.map((c) => c.id))
      for (const c of main) if (!g.owned.has(c.id)) missing.push(c)
      ownedMain = main.length - missing.length
      for (const id of g.owned.keys()) if (!mainIds.has(id)) ownedExtra++
    } else {
      mainCount = official || null
      for (const id of g.owned.keys()) {
        const localId = p.cardLocalIds.get(id)
        if (localId && isMainSetNumber(localId, official)) ownedMain++
        else ownedExtra++
      }
    }

    let costEur = 0
    let missingWithoutPrice = 0
    const lf = p.langFactors[displayLang] ?? 1
    for (const c of missing) {
      const rows = p.setPrices?.get(`${c.id}|${g.market}`) ?? []
      const eur = cheapestEur(rows, p.fx)
      if (eur === null) missingWithoutPrice++
      else costEur += eur * lf
    }

    out.push({
      key,
      setId: g.setId,
      market: g.market,
      displayLang,
      langs,
      set,
      logo: set?.logo ?? p.sets.get(`${g.setId}|en`)?.logo ?? null,
      symbol: set?.symbol ?? p.sets.get(`${g.setId}|en`)?.symbol ?? null,
      official,
      total,
      owned: g.owned,
      ownedLang: new Map([...g.ownedLangs].map(([id, ls]) => [id, ls.has(displayLang) ? displayLang : [...ls][0]])),
      cards,
      mainCount,
      ownedMain,
      ownedExtra,
      missing,
      costEur,
      missingWithoutPrice,
      releaseDate: set?.release_date ?? '',
    })
  }
  return out.sort((a, b) => b.releaseDate.localeCompare(a.releaseDate) || (a.set?.name ?? a.setId).localeCompare(b.set?.name ?? b.setId))
}

/** Kartenliste in der Anzeigesprache, fehlende Bilder aus der EN-Liste ergänzt. */
export function mergedCards(setCards: Map<string, SetCard[]> | null, setId: string, lang: Lang, market: Market): SetCard[] | null {
  if (!setCards) return null
  const own = setCards.get(`${setId}|${lang}`)
  const en = market === 'intl' ? setCards.get(`${setId}|en`) : undefined
  const base = own ?? en
  if (!base) return null
  if (!en || base === en) return base
  const enImages = new Map(en.map((c) => [c.id, c.image]))
  return base.map((c) => (c.image ? c : { ...c, image: enImages.get(c.id) ?? null }))
}
