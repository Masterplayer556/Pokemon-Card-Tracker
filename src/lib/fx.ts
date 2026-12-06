// Wechselkurse von Frankfurter (EZB-Referenzkurse), Basis EUR.
// https://frankfurter.dev – gratis, ohne Key.

import type { Fx } from './types'

export const FRANKFURTER_API = 'https://api.frankfurter.dev/v1'

interface FrankfurterResponse {
  amount: number
  base: string
  date: string
  rates: { CHF?: number; USD?: number }
}

/** Kurse für ein Datum (YYYY-MM-DD) oder die neusten. Am Wochenende liefert die EZB den letzten Werktag. */
export async function fetchFx(date?: string | null, fetchFn: typeof fetch = (...a) => globalThis.fetch(...a)): Promise<Fx> {
  const today = new Date().toISOString().slice(0, 10)
  const path = !date || date >= today ? 'latest' : date
  let lastErr: unknown
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetchFn(`${FRANKFURTER_API}/${path}?base=EUR&symbols=CHF,USD`)
      if (!res.ok) throw new Error(`Frankfurter ${res.status}`)
      const data = (await res.json()) as FrankfurterResponse
      if (!data.rates?.CHF || !data.rates?.USD) throw new Error('Frankfurter: CHF/USD fehlen')
      return { day: data.date, chf: data.rates.CHF, usd: data.rates.USD }
    } catch (e) {
      lastErr = e
      await new Promise((r) => setTimeout(r, 500 * (attempt + 1)))
    }
  }
  throw lastErr
}

/** Kurs für ein Datum aus einer sortierten Liste (letzter Tag ≤ Datum). */
export function fxForDay(rates: Fx[], day: string): Fx | null {
  let best: Fx | null = null
  for (const r of rates) {
    if (r.day <= day && (!best || r.day > best.day)) best = r
  }
  return best
}
