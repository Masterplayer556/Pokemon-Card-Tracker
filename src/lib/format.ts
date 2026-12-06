// Schweizer Formate: CHF 1'234.50, 4.2 %, 06.12.2026.

import type { Currency } from './types'

export const MINUS = '−' // echtes Minuszeichen

/** 1234.5 → "1'234.50" (immer positiv, Vorzeichen separat). */
export function formatNumber(n: number, decimals = 2): string {
  const fixed = Math.abs(n).toFixed(decimals)
  const [int, frac] = fixed.split('.')
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, "'")
  return frac ? `${grouped}.${frac}` : grouped
}

/** "CHF 1'234.50", negativ "−CHF 1'234.50", null → "–". */
export function formatMoney(n: number | null | undefined, cur: Currency, decimals = 2): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '–'
  const rounded = Number(n.toFixed(decimals))
  const sign = rounded < 0 ? MINUS : ''
  return `${sign}${cur} ${formatNumber(rounded, decimals)}`
}

/** Kompakt für Achsen: "1'200", "12.5k" ab 100'000. */
export function formatCompact(n: number): string {
  const a = Math.abs(n)
  const sign = n < 0 ? MINUS : ''
  if (a >= 1_000_000) return `${sign}${formatNumber(a / 1_000_000, 1)} Mio.`
  if (a >= 100_000) return `${sign}${formatNumber(a / 1000, 0)}k`
  if (a === 0) return '0'
  if (a >= 100) return `${sign}${formatNumber(a, 0)}`
  return `${sign}${formatNumber(a, a >= 10 ? 0 : 2)}`
}

export type Direction = 'up' | 'down' | 'flat'

export function direction(n: number | null | undefined, epsilon = 0.005): Direction {
  if (n === null || n === undefined || !Number.isFinite(n) || Math.abs(n) < epsilon) return 'flat'
  return n > 0 ? 'up' : 'down'
}

/** Gewinn/Verlust mit Pfeil: "▲ CHF 12.50", "▼ −CHF 12.50", "● CHF 0.00". */
export function formatGain(n: number | null | undefined, cur: Currency): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '–'
  const d = direction(n)
  const arrow = d === 'up' ? '▲' : d === 'down' ? '▼' : '●'
  return `${arrow} ${formatMoney(d === 'flat' ? 0 : n, cur)}`
}

/** Anteil als Prozent: 0.042 → "4.2 %". */
export function formatPct(p: number | null | undefined, decimals = 1): string {
  if (p === null || p === undefined || !Number.isFinite(p)) return '–'
  const v = Number((p * 100).toFixed(decimals))
  return `${v < 0 ? MINUS : ''}${formatNumber(v, decimals)} %`
}

/** Prozent mit Pfeil: "▲ 4.2 %", "▼ −3.0 %". */
export function formatPctChange(p: number | null | undefined, decimals = 1): string {
  if (p === null || p === undefined || !Number.isFinite(p)) return '–'
  const d = direction(p, 0.0005)
  const arrow = d === 'up' ? '▲' : d === 'down' ? '▼' : '●'
  return `${arrow} ${formatPct(d === 'flat' ? 0 : p, decimals)}`
}

/** "2026-12-06" → "06.12.2026" */
export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '–'
  const [y, m, d] = iso.slice(0, 10).split('-')
  return `${d}.${m}.${y}`
}

/** "2026-12-06" → "06.12." */
export function formatDateShort(iso: string): string {
  const [, m, d] = iso.slice(0, 10).split('-')
  return `${d}.${m}.`
}

/** ISO-Zeitstempel → "06.12.2026, 18:04" in Schweizer Zeit. */
export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '–'
  const dt = new Date(iso)
  const parts = new Intl.DateTimeFormat('de-CH', {
    timeZone: 'Europe/Zurich',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(dt)
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? ''
  return `${get('day')}.${get('month')}.${get('year')}, ${get('hour')}:${get('minute')}`
}

/** Heutiges Datum (YYYY-MM-DD) in Schweizer Zeit. */
export function todayISO(now: Date = new Date()): string {
  return isoInZurich(now)
}

export function isoInZurich(d: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Zurich',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(d)
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? ''
  return `${get('year')}-${get('month')}-${get('day')}`
}

export function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

/** Eingabe "12.50", "12,50", "1'234.50" → 12.5; leer/ungültig → null. */
export function parseAmount(input: string): number | null {
  const t = input.replace(/['’\s]/g, '').replace(',', '.')
  if (t === '') return null
  const n = Number(t)
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null
}
