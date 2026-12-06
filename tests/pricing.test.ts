import { describe, expect, it } from 'vitest'
import {
  cheapestEur,
  convert,
  evaluateItem,
  itemValue,
  makeContext,
  priceTrend,
  rawPrice,
  summarize,
} from '../src/lib/pricing'
import type { Fx, ItemRow, PriceRow } from '../src/lib/types'

const fx: Fx = { day: '2026-12-04', chf: 0.9223, usd: 1.0801 }

function price(p: Partial<PriceRow>): PriceRow {
  return {
    card_id: 'base1-4',
    market: 'intl',
    variant: '',
    set_id: 'base1',
    specific: true,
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
    ...p,
  }
}

function item(p: Partial<ItemRow>): ItemRow {
  return {
    id: 'i1',
    user_id: 'u',
    card_id: 'base1-4',
    lang: 'de',
    set_id: 'base1',
    variant: 'holo|unlimited',
    condition: 'NM',
    purchase_price: null,
    purchase_currency: 'CHF',
    purchase_date: null,
    purchase_fx_chf: null,
    purchase_fx_usd: null,
    sale_price: null,
    sale_currency: null,
    sale_date: null,
    sale_fx_chf: null,
    sale_fx_usd: null,
    note: null,
    photo_path: null,
    created_at: '2026-12-06T10:00:00Z',
    updated_at: '2026-12-06T10:00:00Z',
    ...p,
  }
}

const prices = [
  price({ variant: '', specific: false, cm_trend: 286.93, tcp_market: 907.27 }),
  price({ variant: 'holo|unlimited', cm_trend: 286.93, cm_avg7: 261.13, cm_avg30: 384.31 }),
  price({ variant: 'holo|shadowless|1st-edition', cm_trend: 3096.21 }),
  price({ variant: 'holo|1999-2000-copyright', specific: false }),
]

describe('Rohpreis und Wert', () => {
  const ctx = makeContext({ prices, manual: [], fx })

  it('Cardmarket Trend ist der Rohpreis', () => {
    const r = rawPrice(ctx, 'base1-4', 'de', 'holo|unlimited')!
    expect(r.source).toBe('cardmarket')
    expect(r.eur).toBe(286.93)
    expect(r.specific).toBe(true)
  })

  it('Varianten werden getrennt bewertet', () => {
    expect(rawPrice(ctx, 'base1-4', 'en', 'holo|shadowless|1st-edition')!.eur).toBe(3096.21)
  })

  it('Variante ohne Preis → Kartenpreis, nicht variantengenau', () => {
    const r = rawPrice(ctx, 'base1-4', 'de', 'holo|1999-2000-copyright')!
    expect(r.eur).toBe(286.93)
    expect(r.specific).toBe(false)
  })

  it('Zustandsfaktor: EX = 85 %', () => {
    const v = itemValue(ctx, item({ condition: 'EX' }))
    expect(v.eur).toBeCloseTo(286.93 * 0.85, 6)
  })

  it('Sprachfaktor gilt für API-Preise, nicht für manuelle', () => {
    const c = makeContext({
      prices,
      manual: [{ card_id: 'base1-4', lang: 'de', variant: '', price: 100, currency: 'CHF' }],
      fx,
      langFactors: { de: 0.8 },
    })
    const manual = itemValue(c, item({ lang: 'de' }))
    expect(manual.raw?.source).toBe('manual')
    expect(manual.eur).toBeCloseTo(100 / fx.chf, 6)
    const en = itemValue(c, item({ lang: 'en' }))
    expect(en.eur).toBeCloseTo(286.93, 6)
    const c2 = makeContext({ prices, manual: [], fx, langFactors: { de: 0.8 } })
    expect(itemValue(c2, item({ lang: 'de' })).eur).toBeCloseTo(286.93 * 0.8, 6)
  })

  it('TCGplayer (USD) als Fallback, umgerechnet in EUR', () => {
    const c = makeContext({ prices: [price({ variant: '', tcp_market: 108.01 })], manual: [], fx })
    const r = rawPrice(c, 'base1-4', 'en', 'holo')!
    expect(r.source).toBe('tcgplayer')
    expect(r.eur).toBeCloseTo(100, 6)
  })

  it('ohne Preis → null', () => {
    expect(rawPrice(ctx, 'xy1-1', 'de', 'normal')).toBeNull()
  })
})

describe('Gewinn', () => {
  const ctx = makeContext({ prices, manual: [], fx })

  it('nicht realisiert: Wert heute − Kaufpreis (Kurs vom Kauftag)', () => {
    const it1 = item({ purchase_price: 200, purchase_currency: 'EUR', purchase_fx_chf: 0.95, purchase_fx_usd: 1.1 })
    const r = evaluateItem(ctx, it1, 'CHF')
    expect(r.cost).toBeCloseTo(190, 6) // 200 EUR × 0.95 am Kauftag
    expect(r.value).toBeCloseTo(286.93 * fx.chf, 6)
    expect(r.gain).toBeCloseTo(286.93 * fx.chf - 190, 6)
    expect(r.sold).toBe(false)
  })

  it('realisiert: Verkaufspreis − Kaufpreis', () => {
    const it2 = item({
      purchase_price: 100,
      purchase_currency: 'CHF',
      purchase_fx_chf: 0.95,
      purchase_fx_usd: 1.1,
      sale_price: 150,
      sale_currency: 'CHF',
      sale_date: '2026-12-01',
      sale_fx_chf: 0.93,
      sale_fx_usd: 1.08,
    })
    const r = evaluateItem(ctx, it2, 'CHF')
    expect(r.sold).toBe(true)
    expect(r.gain).toBeCloseTo(50, 6)
    expect(r.value).toBeNull()
  })

  it('Summe: investiert, Wert, Gewinn', () => {
    const s = summarize(
      ctx,
      [
        item({ id: 'a', purchase_price: 100, purchase_currency: 'EUR', purchase_fx_chf: 1, purchase_fx_usd: 1 }),
        item({ id: 'b' }),
        item({ id: 'c', purchase_price: 10, purchase_currency: 'EUR', sale_price: 30, sale_currency: 'EUR', sale_date: '2026-12-01' }),
      ],
      'EUR',
    )
    expect(s.owned).toBe(2)
    expect(s.sold).toBe(1)
    expect(s.value).toBeCloseTo(286.93 * 2, 6)
    expect(s.invested).toBeCloseTo(100, 6)
    expect(s.unrealized).toBeCloseTo(186.93, 6)
    expect(s.realized).toBeCloseTo(20, 6)
    expect(s.withoutCost).toBe(1)
  })
})

describe('Trend und Hilfsfunktionen', () => {
  it('Trend aus eigenem Verlauf, sonst Ø 7 vs. 30 Tage', () => {
    const ctx = makeContext({ prices, manual: [], fx })
    const t = priceTrend(rawPrice(ctx, 'base1-4', 'de', 'holo|unlimited'))!
    expect(t.basis).toBe('avg')
    expect(t.pct).toBeCloseTo(261.13 / 384.31 - 1, 6)
    const withHistory = makeContext({ prices: [price({ variant: 'holo', cm_trend: 110, cm_trend_7d: 100 })], manual: [], fx })
    const t2 = priceTrend(rawPrice(withHistory, 'base1-4', 'de', 'holo'))!
    expect(t2.basis).toBe('history')
    expect(t2.pct).toBeCloseTo(0.1, 6)
  })

  it('Währungen umrechnen', () => {
    expect(convert(100, 'EUR', 'CHF', fx)).toBeCloseTo(92.23, 6)
    expect(convert(92.23, 'CHF', 'EUR', fx)).toBeCloseTo(100, 6)
    expect(convert(50, 'CHF', 'CHF', fx)).toBe(50)
  })

  it('günstigste Variante für "Kosten bis komplett"', () => {
    expect(cheapestEur(prices, fx)).toBe(286.93)
  })
})
