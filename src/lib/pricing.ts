// Wertberechnung – identisch in App und täglichem Job.
//
// Wert pro Exemplar = Rohpreis × Zustandsfaktor × Sprachfaktor
//   Rohpreis: manueller Preis > Cardmarket Trend > TCGplayer Market > Cardmarket 30-Tage-Schnitt
//   Der Sprachfaktor gilt nicht für manuelle Preise (die sind schon sprachgenau).
// Kauf-/Verkaufsbeträge werden mit dem Kurs vom Kauf-/Verkaufstag umgerechnet
// (ohne Kaufdatum: Kurs vom Erfassungstag).

import type {
  Condition,
  Currency,
  Fx,
  ItemRow,
  Lang,
  ManualPriceRow,
  Market,
  PriceRow,
} from './types'
import { DEFAULT_CONDITION_FACTORS, DEFAULT_LANG_FACTORS, marketOf } from './types'

export type PriceSource = 'cardmarket' | 'tcgplayer' | 'manual'

export const SOURCE_LABEL: Record<PriceSource, string> = {
  cardmarket: 'Cardmarket',
  tcgplayer: 'TCGplayer',
  manual: 'manuell',
}

export interface ValueContext {
  prices: Map<string, PriceRow>
  manual: Map<string, ManualPriceRow>
  fx: Fx
  conditionFactors: Record<Condition, number>
  langFactors: Record<Lang, number>
}

export const priceKey = (cardId: string, market: Market, variant: string) => `${cardId}|${market}|${variant}`
export const manualKey = (cardId: string, lang: Lang, variant: string) => `${cardId}|${lang}|${variant}`

export function indexPrices(rows: PriceRow[]): Map<string, PriceRow> {
  const m = new Map<string, PriceRow>()
  for (const r of rows) m.set(priceKey(r.card_id, r.market, r.variant), r)
  return m
}

export function indexManual(rows: ManualPriceRow[]): Map<string, ManualPriceRow> {
  const m = new Map<string, ManualPriceRow>()
  for (const r of rows) m.set(manualKey(r.card_id, r.lang, r.variant), r)
  return m
}

export function makeContext(p: {
  prices: PriceRow[] | Map<string, PriceRow>
  manual: ManualPriceRow[] | Map<string, ManualPriceRow>
  fx: Fx
  conditionFactors?: Partial<Record<Condition, number>> | null
  langFactors?: Partial<Record<Lang, number>> | null
}): ValueContext {
  return {
    prices: p.prices instanceof Map ? p.prices : indexPrices(p.prices),
    manual: p.manual instanceof Map ? p.manual : indexManual(p.manual),
    fx: p.fx,
    conditionFactors: { ...DEFAULT_CONDITION_FACTORS, ...(p.conditionFactors ?? {}) },
    langFactors: { ...DEFAULT_LANG_FACTORS, ...(p.langFactors ?? {}) },
  }
}

// ---------- Währungen ----------

function rate(cur: Currency, fx: Pick<Fx, 'chf' | 'usd'>): number {
  return cur === 'EUR' ? 1 : cur === 'CHF' ? fx.chf : fx.usd
}

export function toEur(amount: number, cur: Currency, fx: Pick<Fx, 'chf' | 'usd'>): number {
  return amount / rate(cur, fx)
}

export function fromEur(eur: number, cur: Currency, fx: Pick<Fx, 'chf' | 'usd'>): number {
  return eur * rate(cur, fx)
}

export function convert(amount: number, from: Currency, to: Currency, fx: Pick<Fx, 'chf' | 'usd'>): number {
  return from === to ? amount : fromEur(toEur(amount, from, fx), to, fx)
}

// ---------- Rohpreis ----------

const hasPrice = (r: PriceRow | undefined): r is PriceRow =>
  !!r && ((r.cm_trend ?? 0) > 0 || (r.tcp_market ?? 0) > 0 || (r.cm_avg30 ?? 0) > 0)

/** Preiszeile für eine Variante; sonst die allgemeine Kartenzeile (nicht variantengenau). */
export function findPriceRow(
  prices: Map<string, PriceRow>,
  cardId: string,
  lang: Lang,
  variant: string,
): { row: PriceRow; specific: boolean } | null {
  const market = marketOf(lang)
  const exact = prices.get(priceKey(cardId, market, variant))
  if (hasPrice(exact)) return { row: exact, specific: exact.specific }
  const general = prices.get(priceKey(cardId, market, ''))
  if (hasPrice(general)) return { row: general, specific: false }
  return null
}

export interface RawPrice {
  eur: number
  source: PriceSource
  /** Preis gilt genau für diese Variante (sonst Hinweis anzeigen) */
  specific: boolean
  /** Basis bei Cardmarket: Trend oder 30-Tage-Schnitt */
  basis?: 'trend' | 'avg30' | 'market'
  row?: PriceRow
  manual?: ManualPriceRow
}

export function rawPriceFromRow(row: PriceRow, specific: boolean, fx: Fx): RawPrice | null {
  if ((row.cm_trend ?? 0) > 0) return { eur: row.cm_trend!, source: 'cardmarket', basis: 'trend', specific, row }
  if ((row.tcp_market ?? 0) > 0) return { eur: toEur(row.tcp_market!, 'USD', fx), source: 'tcgplayer', basis: 'market', specific, row }
  if ((row.cm_avg30 ?? 0) > 0) return { eur: row.cm_avg30!, source: 'cardmarket', basis: 'avg30', specific, row }
  return null
}

export function findManual(ctx: Pick<ValueContext, 'manual'>, cardId: string, lang: Lang, variant: string): ManualPriceRow | null {
  return ctx.manual.get(manualKey(cardId, lang, variant)) ?? ctx.manual.get(manualKey(cardId, lang, '')) ?? null
}

export function rawPrice(ctx: ValueContext, cardId: string, lang: Lang, variant: string): RawPrice | null {
  const m = findManual(ctx, cardId, lang, variant)
  if (m) return { eur: toEur(m.price, m.currency, ctx.fx), source: 'manual', specific: true, manual: m }
  const found = findPriceRow(ctx.prices, cardId, lang, variant)
  return found ? rawPriceFromRow(found.row, found.specific, ctx.fx) : null
}

export interface ItemValue {
  raw: RawPrice | null
  conditionFactor: number
  langFactor: number
  /** Wert des Exemplars in EUR (null = kein Preis bekannt) */
  eur: number | null
}

export function itemValue(ctx: ValueContext, item: Pick<ItemRow, 'card_id' | 'lang' | 'variant' | 'condition'>): ItemValue {
  const raw = rawPrice(ctx, item.card_id, item.lang, item.variant)
  const conditionFactor = ctx.conditionFactors[item.condition] ?? 1
  const langFactor = raw?.source === 'manual' ? 1 : (ctx.langFactors[item.lang] ?? 1)
  return { raw, conditionFactor, langFactor, eur: raw ? raw.eur * conditionFactor * langFactor : null }
}

// ---------- Kauf / Verkauf / Gewinn ----------

function fxOf(chf: number | null, usd: number | null, fallback: Fx): Pick<Fx, 'chf' | 'usd'> {
  return { chf: chf ?? fallback.chf, usd: usd ?? fallback.usd }
}

/** Kaufpreis in Zielwährung (Kurs vom Kauf-/Erfassungstag). */
export function purchaseCost(item: ItemRow, cur: Currency, fallbackFx: Fx): number | null {
  if (item.purchase_price === null || item.purchase_price === undefined) return null
  return convert(item.purchase_price, item.purchase_currency, cur, fxOf(item.purchase_fx_chf, item.purchase_fx_usd, fallbackFx))
}

/** Verkaufspreis in Zielwährung (Kurs vom Verkaufstag). */
export function saleAmount(item: ItemRow, cur: Currency, fallbackFx: Fx): number | null {
  if (item.sale_price === null || item.sale_price === undefined || !item.sale_currency) return null
  return convert(item.sale_price, item.sale_currency, cur, fxOf(item.sale_fx_chf, item.sale_fx_usd, fallbackFx))
}

export const isSold = (item: Pick<ItemRow, 'sale_date'>) => !!item.sale_date

export interface ItemResult extends ItemValue {
  /** aktueller Wert in Zielwährung (nur im Besitz) */
  value: number | null
  cost: number | null
  sale: number | null
  /** realisiert (verkauft) oder nicht realisiert (Wert heute − Kaufpreis) */
  gain: number | null
  gainPct: number | null
  sold: boolean
}

export function evaluateItem(ctx: ValueContext, item: ItemRow, cur: Currency): ItemResult {
  const v = itemValue(ctx, item)
  const sold = isSold(item)
  const cost = purchaseCost(item, cur, ctx.fx)
  const sale = sold ? saleAmount(item, cur, ctx.fx) : null
  const value = !sold && v.eur !== null ? fromEur(v.eur, cur, ctx.fx) : null
  const basis = sold ? sale : value
  const gain = cost !== null && basis !== null ? basis - cost : null
  const gainPct = gain !== null && cost ? gain / cost : null
  return { ...v, value, cost, sale, gain, gainPct, sold }
}

export interface Summary {
  /** Wert aller Karten im Besitz */
  value: number
  /** Kaufpreise der Karten im Besitz (nur bekannte) */
  invested: number
  /** Wert − Kaufpreis, nur Karten mit Kaufpreis und Preis */
  unrealized: number
  /** Verkaufserlös − Kaufpreis der verkauften Karten */
  realized: number
  owned: number
  sold: number
  priced: number
  withoutCost: number
  withoutPrice: number
}

export function summarize(ctx: ValueContext, items: ItemRow[], cur: Currency): Summary {
  const s: Summary = { value: 0, invested: 0, unrealized: 0, realized: 0, owned: 0, sold: 0, priced: 0, withoutCost: 0, withoutPrice: 0 }
  for (const item of items) {
    const r = evaluateItem(ctx, item, cur)
    if (r.sold) {
      s.sold++
      if (r.gain !== null) s.realized += r.gain
      continue
    }
    s.owned++
    if (r.value !== null) {
      s.value += r.value
      s.priced++
    } else s.withoutPrice++
    if (r.cost !== null) {
      s.invested += r.cost
      if (r.gain !== null) s.unrealized += r.gain
    } else s.withoutCost++
  }
  return s
}

// ---------- Trend pro Karte ----------

export interface PriceTrend {
  pct: number
  /** 'history' = eigener Verlauf (Preis vor 7 Tagen), 'avg' = Cardmarket Ø 7 vs. 30 Tage */
  basis: 'history' | 'avg'
  label: string
}

export function priceTrend(raw: RawPrice | null): PriceTrend | null {
  if (!raw || raw.source === 'manual' || !raw.row) return null
  const r = raw.row
  if (raw.source === 'cardmarket' && raw.basis === 'trend' && r.cm_trend && r.cm_trend_7d) {
    return { pct: r.cm_trend / r.cm_trend_7d - 1, basis: 'history', label: '7 Tage' }
  }
  if (raw.source === 'tcgplayer' && r.tcp_market && r.tcp_market_7d) {
    return { pct: r.tcp_market / r.tcp_market_7d - 1, basis: 'history', label: '7 Tage' }
  }
  if (r.cm_avg7 && r.cm_avg30) {
    return { pct: r.cm_avg7 / r.cm_avg30 - 1, basis: 'avg', label: 'Ø 7 vs. 30 Tage' }
  }
  return null
}

/** Günstigster Rohpreis einer Karte über alle Varianten (für "Kosten bis komplett"). */
export function cheapestEur(rows: PriceRow[], fx: Fx): number | null {
  let best: number | null = null
  for (const r of rows) {
    if (r.variant.split('|')[3]) continue // Sondergrössen (Jumbo) nicht als "günstigste Variante"
    const p = rawPriceFromRow(r, r.specific, fx)
    if (p && (best === null || p.eur < best)) best = p.eur
  }
  return best
}
