/**
 * Card Tracker – täglicher Job
 *
 *   1. Wechselkurse (Frankfurter) speichern
 *   2. Set-Listen der Sets aktualisieren, in denen jemand Karten hat
 *   3. Preise holen (TCGdex): eigene Karten täglich, übrige Set-Karten reihum
 *   4. Preisverlauf (eigene Karten) und Gesamtwert pro Nutzer als Snapshot speichern
 *
 * Läuft in GitHub Actions und später unverändert als Cron auf dem Raspberry Pi:
 *   SUPABASE_URL=… SUPABASE_SERVICE_KEY=… npm run job
 *
 * Umgebungsvariablen:
 *   SUPABASE_URL               z. B. https://xyz.supabase.co (Pi: http://localhost:8000)
 *   SUPABASE_SERVICE_KEY       service_role-Key (umgeht RLS, nur serverseitig!)
 *   CT_CONCURRENCY             gleichzeitige TCGdex-Anfragen (Standard 6)
 *   CT_SET_PRICE_MAX_AGE_DAYS  Preise fremder Set-Karten so oft erneuern (Standard 3)
 *   CT_DRY_RUN=1               nichts schreiben, nur berichten
 */

import { createClient } from '@supabase/supabase-js'
import { resolveById, toCardRow } from '../src/lib/catalog'
import { todayISO } from '../src/lib/format'
import { fetchFx } from '../src/lib/fx'
import { makeContext, summarize } from '../src/lib/pricing'
import { tcgdex, type TcgCard } from '../src/lib/tcgdex'
import type {
  CardRow,
  Currency,
  ItemRow,
  Lang,
  ManualPriceRow,
  Market,
  PriceRow,
  SetRow,
  SettingsRow,
  SnapshotRow,
} from '../src/lib/types'
import { marketOf, priceLangOf } from '../src/lib/types'
import { extractPrices } from '../src/lib/variants'

const SUPABASE_URL = process.env.SUPABASE_URL
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY
const CONCURRENCY = Number(process.env.CT_CONCURRENCY ?? 6)
const SET_PRICE_MAX_AGE_DAYS = Number(process.env.CT_SET_PRICE_MAX_AGE_DAYS ?? 3)
const DRY_RUN = process.env.CT_DRY_RUN === '1'

if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY) {
  console.error('Fehlt: SUPABASE_URL und/oder SUPABASE_SERVICE_KEY (siehe docs/setup.md).')
  process.exit(2)
}

/** Rolle des Keys: Mit dem anon/publishable-Key scheitert der Job an "permission denied". */
function keyRole(key: string): string | null {
  if (key.startsWith('sb_secret_')) return 'service_role'
  if (key.startsWith('sb_publishable_')) return 'anon'
  try {
    return (JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString('utf8')) as { role?: string }).role ?? null
  } catch {
    return null
  }
}
const role = keyRole(SUPABASE_SERVICE_KEY)
if (role !== null && role !== 'service_role') {
  console.error(
    `SUPABASE_SERVICE_KEY ist ein "${role}"-Key, nötig ist der service_role-Key (bzw. ein sb_secret_-Key). ` +
      'GitHub → Settings → Secrets → Actions → SUPABASE_SERVICE_KEY ersetzen (siehe docs/setup.md, Schritt 2).',
  )
  process.exit(2)
}

const db = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
})

const log = (...a: unknown[]) => console.log(new Date().toISOString().slice(11, 19), ...a)

// ---------- Hilfen ----------

/** Primärschlüssel je Tabelle: Seiten ohne eindeutige Sortierung können Zeilen doppelt liefern oder auslassen. */
const ORDER_KEYS: Record<string, string[]> = {
  ct_items: ['id'],
  ct_cards: ['card_id', 'lang'],
  ct_prices: ['card_id', 'market', 'variant'],
  ct_settings: ['user_id'],
  ct_manual_prices: ['user_id', 'card_id', 'lang', 'variant'],
}

async function selectAll<T>(table: string, columns = '*'): Promise<T[]> {
  const keys = ORDER_KEYS[table]
  if (!keys) throw new Error(`selectAll: Sortierschlüssel für ${table} fehlt`)
  const out: T[] = []
  const size = 1000
  for (let from = 0; ; from += size) {
    let q = db.from(table).select(columns)
    for (const k of keys) q = q.order(k)
    const { data, error } = await q.range(from, from + size - 1)
    if (error) throw new Error(`${table}: ${error.message}`)
    out.push(...((data ?? []) as T[]))
    if (!data || data.length < size) break
  }
  return out
}

async function upsert(table: string, rows: object[], onConflict: string): Promise<void> {
  if (DRY_RUN || rows.length === 0) return
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await db.from(table).upsert(rows.slice(i, i + 500), { onConflict })
    if (error) throw new Error(`${table}: ${error.message}`)
  }
}

async function pool<T>(items: T[], n: number, fn: (item: T) => Promise<void>): Promise<void> {
  let next = 0
  const workers = Array.from({ length: Math.min(n, items.length) }, async () => {
    while (next < items.length) {
      const item = items[next++]
      await fn(item)
    }
  })
  await Promise.all(workers)
}

// ---------- Job ----------

interface Stats {
  fxDay?: string
  items: number
  users: number
  sets: number
  ownedCards: number
  pricedCards: number
  setCardsRefreshed: number
  notFound: number
  errors: number
  historyRows: number
  snapshots: number
  cardsAdded: number
  durationS?: number
}

async function main() {
  const t0 = Date.now()
  const stats: Stats = {
    items: 0,
    users: 0,
    sets: 0,
    ownedCards: 0,
    pricedCards: 0,
    setCardsRefreshed: 0,
    notFound: 0,
    errors: 0,
    historyRows: 0,
    snapshots: 0,
    cardsAdded: 0,
  }

  let runId: number | null = null
  if (!DRY_RUN) {
    const { data, error } = await db.from('ct_job_runs').insert({ job: 'daily' }).select('id').single()
    if (error) {
      const hint = /permission denied/i.test(error.message)
        ? 'ist SUPABASE_SERVICE_KEY wirklich der service_role-Key?'
        : 'ist die SQL-Migration ausgeführt?'
      throw new Error(`ct_job_runs: ${error.message} – ${hint}`)
    }
    runId = data.id
  }

  const finish = async (status: 'ok' | 'warning' | 'error', error?: string) => {
    stats.durationS = Math.round((Date.now() - t0) / 1000)
    log(`Fertig: ${status}`, JSON.stringify(stats))
    if (runId !== null) {
      await db
        .from('ct_job_runs')
        .update({ status, stats, error: error ?? null, finished_at: new Date().toISOString() })
        .eq('id', runId)
    }
  }

  try {
    const today = todayISO()

    // 1. Wechselkurse
    const fx = await fetchFx()
    stats.fxDay = fx.day
    log(`Wechselkurs ${fx.day}: 1 EUR = ${fx.chf} CHF = ${fx.usd} USD`)
    await upsert('ct_fx_rates', [{ day: fx.day, chf: fx.chf, usd: fx.usd, fetched_at: new Date().toISOString() }], 'day')

    // 2. Exemplare aller Nutzer
    const items = await selectAll<ItemRow>('ct_items')
    stats.items = items.length
    if (items.length === 0) {
      log('Noch keine Karten erfasst.')
      await finish('ok')
      return
    }

    const owned = new Map<string, { cardId: string; market: Market; setId: string; langs: Set<Lang> }>()
    const setGroups = new Map<string, { setId: string; market: Market; langs: Set<Lang> }>()
    for (const it of items) {
      const market = marketOf(it.lang)
      const ok = `${it.card_id}|${market}`
      if (!owned.has(ok)) owned.set(ok, { cardId: it.card_id, market, setId: it.set_id, langs: new Set() })
      owned.get(ok)!.langs.add(it.lang)
      const sk = `${it.set_id}|${market}`
      if (!setGroups.has(sk)) setGroups.set(sk, { setId: it.set_id, market, langs: new Set() })
      setGroups.get(sk)!.langs.add(it.lang)
    }
    stats.ownedCards = owned.size
    stats.sets = setGroups.size
    stats.users = new Set(items.map((i) => i.user_id)).size
    log(`${items.length} Exemplare, ${owned.size} Karten, ${setGroups.size} Sets, ${stats.users} Nutzer`)

    // 3. Set-Listen
    const setRows: SetRow[] = []
    const setCards = new Map<string, string[]>() // set|market → card ids
    const setJobs = [...setGroups.values()].flatMap((g) => {
      const langs = g.market === 'intl' ? [...new Set<Lang>(['en', ...g.langs])] : [g.market as Lang]
      return langs.map((lang) => ({ ...g, lang }))
    })
    await pool(setJobs, CONCURRENCY, async (j) => {
      try {
        const s = await tcgdex.set(j.lang, j.setId)
        if (!s) return
        setRows.push({
          set_id: j.setId,
          lang: j.lang,
          name: s.name,
          serie_id: s.serie?.id ?? null,
          serie_name: s.serie?.name ?? null,
          release_date: s.releaseDate ?? null,
          logo: s.logo ?? null,
          symbol: s.symbol ?? null,
          official: s.cardCount?.official ?? null,
          total: s.cardCount?.total ?? null,
          cards: s.cards.map((c) => ({ id: c.id, localId: String(c.localId), name: c.name, image: c.image ?? null })),
        })
        const key = `${j.setId}|${j.market}`
        const ids = new Set([...(setCards.get(key) ?? []), ...s.cards.map((c) => c.id)])
        setCards.set(key, [...ids])
      } catch (e) {
        stats.errors++
        log(`Set ${j.lang}/${j.setId}: ${(e as Error).message}`)
      }
    })
    await upsert('ct_sets', setRows, 'set_id,lang')

    // 4. Fehlende Katalogeinträge (z. B. wenn die App offline erfasst hat)
    const cardKeys = new Set((await selectAll<Pick<CardRow, 'card_id' | 'lang'>>('ct_cards', 'card_id,lang')).map((c) => `${c.card_id}|${c.lang}`))
    const missingCards = [...new Set(items.map((i) => `${i.card_id}|${i.lang}`))].filter((k) => !cardKeys.has(k))
    const newCards: CardRow[] = []
    await pool(missingCards, CONCURRENCY, async (k) => {
      const [cardId, lang] = k.split('|') as [string, Lang]
      try {
        const rc = await resolveById(lang, cardId)
        if (rc) newCards.push(toCardRow(rc))
      } catch (e) {
        stats.errors++
        log(`Karte ${k}: ${(e as Error).message}`)
      }
    })
    await upsert('ct_cards', newCards, 'card_id,lang')
    stats.cardsAdded = newCards.length

    // 5. Preise: eigene Karten immer, fremde Set-Karten wenn älter als N Tage
    const lastFetched = new Map<string, string>()
    for (const p of await selectAll<Pick<PriceRow, 'card_id' | 'market' | 'fetched_at'>>('ct_prices', 'card_id,market,fetched_at')) {
      const k = `${p.card_id}|${p.market}`
      if (p.fetched_at && (!lastFetched.has(k) || p.fetched_at > lastFetched.get(k)!)) lastFetched.set(k, p.fetched_at)
    }
    const cutoff = new Date(Date.now() - SET_PRICE_MAX_AGE_DAYS * 86400_000).toISOString()
    const toFetch = new Map<string, { cardId: string; market: Market; setId: string; isOwned: boolean }>()
    for (const [k, o] of owned) toFetch.set(k, { cardId: o.cardId, market: o.market, setId: o.setId, isOwned: true })
    for (const [sk, ids] of setCards) {
      const [setId, market] = sk.split('|') as [string, Market]
      for (const cardId of ids) {
        const k = `${cardId}|${market}`
        if (toFetch.has(k)) continue
        const last = lastFetched.get(k)
        if (!last || last < cutoff) toFetch.set(k, { cardId, market, setId, isOwned: false })
      }
    }
    log(`Preise holen: ${toFetch.size} Karten (${owned.size} eigene)`)

    const priceRows: PriceRow[] = []
    const historyRows: object[] = []
    const fetchedAt = new Date().toISOString()
    await pool([...toFetch.values()], CONCURRENCY, async (t) => {
      try {
        let card: TcgCard | null = await tcgdex.card(priceLangOf(t.market), t.cardId)
        if (!card && t.market === 'intl') card = await tcgdex.card('de', t.cardId)
        if (!card) {
          stats.notFound++
          return
        }
        const rows = extractPrices(card).map((p) => ({ card_id: t.cardId, market: t.market, set_id: t.setId, fetched_at: fetchedAt, ...p }))
        priceRows.push(...rows)
        if (t.isOwned) {
          stats.pricedCards++
          for (const r of rows) {
            historyRows.push({
              card_id: r.card_id,
              market: r.market,
              variant: r.variant,
              day: today,
              cm_trend: r.cm_trend,
              cm_avg1: r.cm_avg1,
              cm_avg7: r.cm_avg7,
              cm_avg30: r.cm_avg30,
              cm_low: r.cm_low,
              tcp_market: r.tcp_market,
            })
          }
        } else stats.setCardsRefreshed++
      } catch (e) {
        stats.errors++
        log(`Preis ${t.market}/${t.cardId}: ${(e as Error).message}`)
      }
    })
    await upsert('ct_prices', priceRows, 'card_id,market,variant')
    await upsert('ct_price_history', historyRows, 'card_id,market,variant,day')
    stats.historyRows = historyRows.length

    // 6. Snapshots pro Nutzer (gleiche Rechnung wie in der App)
    const ownedIds = [...new Set([...owned.values()].map((o) => o.cardId))]
    const ownedPrices: PriceRow[] = DRY_RUN ? priceRows : []
    if (!DRY_RUN) {
      for (let i = 0; i < ownedIds.length; i += 150) {
        // Seitenweise: pro Karte gibt es mehrere Preiszeilen (Varianten × Markt), 150 Karten
        // können mehr als die 1000 Zeilen ergeben, die PostgREST pro Anfrage höchstens liefert.
        const chunk = ownedIds.slice(i, i + 150)
        for (let from = 0; ; from += 1000) {
          const { data, error } = await db
            .from('ct_prices')
            .select('*')
            .in('card_id', chunk)
            .order('card_id')
            .order('market')
            .order('variant')
            .range(from, from + 999)
          if (error) throw new Error(`ct_prices: ${error.message}`)
          ownedPrices.push(...((data ?? []) as PriceRow[]))
          if (!data || data.length < 1000) break
        }
      }
    }
    const settings = new Map((await selectAll<SettingsRow>('ct_settings')).map((s) => [s.user_id!, s]))
    const manualAll = await selectAll<ManualPriceRow>('ct_manual_prices')
    const byUser = new Map<string, ItemRow[]>()
    for (const it of items) {
      if (!byUser.has(it.user_id)) byUser.set(it.user_id, [])
      byUser.get(it.user_id)!.push(it)
    }
    const snapshots: SnapshotRow[] = []
    for (const [userId, userItems] of byUser) {
      const s = settings.get(userId)
      const ctx = makeContext({
        prices: ownedPrices,
        manual: manualAll.filter((m) => m.user_id === userId),
        fx,
        conditionFactors: s?.condition_factors,
        langFactors: s?.lang_factors,
      })
      const sum = (cur: Currency) => summarize(ctx, userItems, cur)
      const eur = sum('EUR')
      const chf = sum('CHF')
      const usd = sum('USD')
      const r2 = (n: number) => Math.round(n * 100) / 100
      snapshots.push({
        user_id: userId,
        day: today,
        value_eur: r2(eur.value),
        value_chf: r2(chf.value),
        value_usd: r2(usd.value),
        invested_eur: r2(eur.invested),
        invested_chf: r2(chf.invested),
        invested_usd: r2(usd.invested),
        items: eur.owned,
        priced: eur.priced,
      })
    }
    await upsert('ct_value_snapshots', snapshots, 'user_id,day')
    stats.snapshots = snapshots.length

    await finish(stats.errors > 0 || stats.notFound > 0 ? 'warning' : 'ok')
  } catch (e) {
    const msg = (e as Error).message
    console.error(e)
    await finish('error', msg)
    process.exitCode = 1
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
