// Kartennummern verstehen: "4/102", "004", "TG01", "Glurak 4/102".

export interface ParsedQuery {
  name: string | null
  number: string | null
  /** Zahl hinter dem Schrägstrich (Set-Grösse), z. B. 102 bei "4/102" */
  total: number | null
}

const NUMBER_TOKEN = /^([A-Za-z]{0,5}-?\d{1,4}[A-Za-z]?)(?:\/([A-Za-z]{0,5}\d{1,4}))?$/

export function parseQuery(input: string): ParsedQuery {
  const tokens = input.trim().split(/\s+/).filter(Boolean)
  let number: string | null = null
  let total: number | null = null
  const nameParts: string[] = []
  for (const t of tokens) {
    const m: RegExpExecArray | null = !number && /\d/.test(t) ? NUMBER_TOKEN.exec(t) : null
    if (m) {
      number = m[1]
      if (m[2]) {
        const n = Number(m[2].replace(/^[A-Za-z]+/, ''))
        total = Number.isFinite(n) && n > 0 ? n : null
      }
    } else {
      nameParts.push(t)
    }
  }
  const name = nameParts.join(' ').trim()
  return { name: name || null, number, total }
}

/** "004" → "4", "TG01" → "TG1", "sv001" → "SV1" (für Vergleiche). */
export function normalizeLocalId(id: string | number): string {
  return String(id)
    .trim()
    .toUpperCase()
    .replace(/^([A-Z-]*)0+(\d)/, '$1$2')
}

export function sameLocalId(a: string | number, b: string | number): boolean {
  return normalizeLocalId(a) === normalizeLocalId(b)
}

/** Varianten mit führenden Nullen für die TCGdex-Suche ("4" → 4, 04, 004). */
export function localIdCandidates(input: string): string[] {
  const t = input.trim()
  const m = /^([A-Za-z-]*)(\d+)([A-Za-z]?)$/.exec(t)
  if (!m) return [t]
  const [, prefix, digits, suffix] = m
  const n = String(Number(digits))
  const out = new Set<string>([t, t.toUpperCase()])
  for (const width of [n.length, 2, 3]) {
    if (width >= n.length) {
      const padded = n.padStart(width, '0')
      out.add(`${prefix}${padded}${suffix}`)
      out.add(`${prefix.toUpperCase()}${padded}${suffix}`)
    }
  }
  return [...out]
}

/** Zahl in der Nummer für Sortierung ("TG05" → 5, "SWSH001" → 1). */
export function numericPart(id: string): number {
  const m = /(\d+)/.exec(id)
  return m ? Number(m[1]) : Number.MAX_SAFE_INTEGER
}

export function compareLocalId(a: string, b: string): number {
  const pa = /^[A-Za-z-]+/.exec(a)?.[0] ?? ''
  const pb = /^[A-Za-z-]+/.exec(b)?.[0] ?? ''
  if (pa !== pb) return pa === '' ? -1 : pb === '' ? 1 : pa.localeCompare(pb)
  return numericPart(a) - numericPart(b) || a.localeCompare(b)
}

/** Gehört die Nummer zum Hauptset (≤ offizielle Anzahl) oder ist sie eine Secret Rare / Extra? */
export function isMainSetNumber(localId: string, official: number | null | undefined): boolean {
  if (!official) return true
  if (!/^\d+$/.test(localId.trim())) return false
  return Number(localId) <= official
}
