import { describe, expect, it } from 'vitest'
import {
  addDays,
  formatDate,
  formatGain,
  formatMoney,
  formatNumber,
  formatPct,
  formatPctChange,
  parseAmount,
  todayISO,
} from '../src/lib/format'

describe('Schweizer Formate', () => {
  it('Tausendertrennzeichen mit Apostroph', () => {
    expect(formatNumber(1234.5)).toBe("1'234.50")
    expect(formatNumber(1234567.891)).toBe("1'234'567.89")
    expect(formatNumber(12)).toBe('12.00')
  })

  it('Beträge wie CHF 1\'234.50', () => {
    expect(formatMoney(1234.5, 'CHF')).toBe("CHF 1'234.50")
    expect(formatMoney(286.93, 'EUR')).toBe('EUR 286.93')
    expect(formatMoney(-12.5, 'CHF')).toBe('−CHF 12.50')
    expect(formatMoney(null, 'CHF')).toBe('–')
  })

  it('Gewinn mit ▲, Verlust mit ▼ und Minuszeichen', () => {
    expect(formatGain(12.5, 'CHF')).toBe('▲ CHF 12.50')
    expect(formatGain(-3, 'USD')).toBe('▼ −USD 3.00')
    expect(formatGain(0, 'CHF')).toBe('● CHF 0.00')
  })

  it('Prozent', () => {
    expect(formatPct(0.042)).toBe('4.2 %')
    expect(formatPctChange(0.042)).toBe('▲ 4.2 %')
    expect(formatPctChange(-0.1)).toBe('▼ −10.0 %')
  })

  it('Datum', () => {
    expect(formatDate('2026-12-06')).toBe('06.12.2026')
    expect(addDays('2026-12-06', -7)).toBe('2026-11-29')
    expect(todayISO(new Date('2026-12-06T23:30:00Z'))).toBe('2026-12-07')
  })

  it('Betragseingabe', () => {
    expect(parseAmount("1'234.50")).toBe(1234.5)
    expect(parseAmount('12,5')).toBe(12.5)
    expect(parseAmount('')).toBeNull()
    expect(parseAmount('abc')).toBeNull()
  })
})
