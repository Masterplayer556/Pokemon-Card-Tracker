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
      // "RC1/RC32", "TG01/TG30": Die Zahl hinter dem Präfix ist die Grösse einer Unter-Serie,
      // nicht des Sets – nicht als Set-Grösse filtern, sonst gibt es keine Treffer.
      if (m[2] && /^\d+$/.test(m[2])) {
        const n = Number(m[2])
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

/**
 * Präfix der Hauptnummern eines Sets. Meist leer ("1" … "102"); bei Promo-Sets, in denen
 * jede Karte ein Präfix hat (SWSH001, SM01, XY01 …), das häufigste Präfix.
 */
export function mainNumberPrefix(localIds: string[]): string {
  const counts = new Map<string, number>()
  for (const id of localIds) {
    const m = /^([A-Za-z-]*)\d+$/.exec(id.trim())
    if (!m) continue
    const prefix = m[1].toUpperCase()
    if (prefix === '') return ''
    counts.set(prefix, (counts.get(prefix) ?? 0) + 1)
  }
  let best = ''
  let bestCount = 0
  for (const [prefix, n] of counts) if (n > bestCount) [best, bestCount] = [prefix, n]
  return best
}

/**
 * Gehört die Nummer zum Hauptset (≤ offizielle Anzahl) oder ist sie eine Secret Rare / Extra?
 * `prefix`: Präfix der Hauptnummern (siehe mainNumberPrefix), z. B. "SWSH" bei Promo-Sets.
 */
export function isMainSetNumber(localId: string, official: number | null | undefined, prefix = ''): boolean {
  if (!official) return true
  let id = localId.trim()
  if (prefix) {
    if (!id.toUpperCase().startsWith(prefix)) return false
    id = id.slice(prefix.length)
  }
  if (!/^\d+$/.test(id)) return false
  return Number(id) <= official
}
