import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string

export const supabase = createClient(url, anonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
})

export const PHOTO_BUCKET = 'ct-photos'

/**
 * Alle Zeilen holen (PostgREST liefert max. 1000 pro Anfrage). `order` muss die Zeilen eindeutig
 * sortieren (z. B. Primärschlüssel), sonst können Seiten Zeilen doppelt liefern oder auslassen.
 */
export async function selectAll<T>(table: string, columns: string, order: string[]): Promise<T[]> {
  const out: T[] = []
  const size = 1000
  for (let from = 0; ; from += size) {
    let q = supabase.from(table).select(columns)
    for (const k of order) q = q.order(k)
    q = q.range(from, from + size - 1)
    const { data, error } = await q
    if (error) throw error
    out.push(...((data ?? []) as T[]))
    if (!data || data.length < size) break
  }
  return out
}
