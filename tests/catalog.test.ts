import { describe, expect, it } from 'vitest'
import { toPriceRows } from '../src/lib/catalog'
import type { PriceRow } from '../src/lib/types'

describe('toPriceRows', () => {
  it('übernimmt nur Spalten der Tabelle ct_prices (keine View-Spalten)', () => {
    // So kommen Preise aus der View ct_my_prices (Kartendetail → "+ Weiteres Exemplar")
    const fromView: PriceRow = {
      card_id: 'base1-4',
      market: 'intl',
      variant: '',
      set_id: 'base1',
      specific: false,
      cm_trend: 400,
      cm_avg: null,
      cm_low: null,
      cm_avg1: null,
      cm_avg7: null,
      cm_avg30: 380,
      tcp_market: null,
      tcp_low: null,
      tcp_mid: null,
      tcp_high: null,
      cm_updated: null,
      tcp_updated: null,
      fetched_at: '2026-01-01T00:00:00Z',
      day_7d: '2026-11-29',
      cm_trend_7d: 390,
      tcp_market_7d: null,
      day_30d: '2026-11-06',
      cm_trend_30d: 350,
      tcp_market_30d: null,
    }
    const [row] = toPriceRows({ cardId: 'base1-4', market: 'intl', setId: 'base1', prices: [fromView] }, '2026-12-06T12:00:00Z')
    expect(Object.keys(row).sort()).toEqual(
      [
        'card_id', 'market', 'set_id', 'variant', 'specific', 'fetched_at',
        'cm_trend', 'cm_avg', 'cm_low', 'cm_avg1', 'cm_avg7', 'cm_avg30',
        'tcp_market', 'tcp_low', 'tcp_mid', 'tcp_high', 'cm_updated', 'tcp_updated',
      ].sort(),
    )
    expect(row.fetched_at).toBe('2026-12-06T12:00:00Z')
    expect(row.cm_trend).toBe(400)
  })
})
