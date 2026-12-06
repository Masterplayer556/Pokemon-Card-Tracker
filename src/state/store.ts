// Zentraler Zustand: Daten aus Supabase, lokal zwischengespeichert (offline + schneller Start).

import { batch, computed, signal } from '@preact/signals'
import { get as idbGet, set as idbSet, del as idbDel } from 'idb-keyval'
import { toCardRow, toPriceRows, type ResolvedCard, resolveById } from '../lib/catalog'
import { todayISO } from '../lib/format'
import { fetchFx, fxForDay } from '../lib/fx'
import { evaluateItem, makeContext, priceKey, type ItemResult } from '../lib/pricing'
import { PHOTO_BUCKET, selectAll, supabase } from '../lib/supabase'
import { tcgdex } from '../lib/tcgdex'
import { replace } from './router'
import type {
  CardRow,
  Condition,
  Currency,
  Fx,
  ItemRow,
  JobRunRow,
  Lang,
  ManualPriceRow,
  PriceRow,
  SetCard,
  SetRow,
  SettingsRow,
  SnapshotRow,
} from '../lib/types'
import { DEFAULT_CONDITION_FACTORS, DEFAULT_LANG_FACTORS, marketOf } from '../lib/types'
import { toast } from './ui'

// ---------- Typen ----------

export interface AppData {
  userId: string
  items: ItemRow[]
  cards: CardRow[]
  prices: PriceRow[]
  manual: ManualPriceRow[]
  settings: SettingsRow
  sets: SetRow[]
  fxHistory: Fx[]
  snapshots: SnapshotRow[]
  lastJob: JobRunRow | null
  syncedAt: string | null
}

export interface AuthState {
  status: 'loading' | 'in' | 'out'
  userId?: string
  email?: string
  /** Offline gestartet: nur Ansicht aus dem Cache */
  offline?: boolean
  recovery?: boolean
}

const CACHE_VERSION = 1
const cacheKey = (userId: string) => `ct:data:v${CACHE_VERSION}:${userId}`
const setCacheKey = (userId: string) => `ct:sets:v${CACHE_VERSION}:${userId}`

export const DEFAULT_SETTINGS: SettingsRow = {
  currency: 'CHF',
  condition_factors: { ...DEFAULT_CONDITION_FACTORS },
  lang_factors: { ...DEFAULT_LANG_FACTORS },
}

/** Notfall-Kurs, falls noch nie ein Kurs geladen werden konnte. */
const FALLBACK_FX: Fx = { day: '1970-01-01', chf: 0.93, usd: 1.08 }

// ---------- Signale ----------

export const auth = signal<AuthState>({ status: 'loading' })
export const data = signal<AppData | null>(null)
export const syncState = signal<{ state: 'idle' | 'syncing' | 'offline' | 'error'; message?: string }>({ state: 'idle' })
export const online = signal<boolean>(navigator.onLine)

/** Kartenlisten und Preise aller Karten meiner Sets (für den Sets-Tab, lazy). */
export const setDetails = signal<{ cards: Map<string, SetCard[]>; prices: Map<string, PriceRow[]>; loadedAt: string } | null>(null)

window.addEventListener('online', () => {
  online.value = true
  if (auth.value.status !== 'in') return
  if (auth.value.offline) void leaveOfflineMode()
  else void refresh()
})

/**
 * Offline gestartet (Sitzung konnte nicht erneuert werden): sobald wieder Netz da ist,
 * die Sitzung erneuern und normal weiterarbeiten. Ohne gültige Sitzung → Login.
 */
async function leaveOfflineMode(): Promise<void> {
  const { data: s } = await supabase.auth.getSession().catch(() => ({ data: { session: null } }))
  if (!auth.value.offline) return // onAuthStateChange war schneller
  const session = s.session
  if (!session) {
    if (navigator.onLine) auth.value = { status: 'out' }
    return
  }
  const changed = auth.value.userId !== session.user.id
  auth.value = { status: 'in', userId: session.user.id, email: session.user.email, offline: false }
  if (changed) await onSignedIn(session.user.id)
  else await refresh()
}
window.addEventListener('offline', () => (online.value = false))

// ---------- Abgeleitete Werte ----------

export const settings = computed<SettingsRow>(() => data.value?.settings ?? DEFAULT_SETTINGS)
export const currency = computed<Currency>(() => settings.value.currency)
export const fx = computed<Fx>(() => {
  const h = data.value?.fxHistory
  return h && h.length ? h[h.length - 1] : FALLBACK_FX
})

export const cardMap = computed(() => {
  const m = new Map<string, CardRow>()
  for (const c of data.value?.cards ?? []) m.set(`${c.card_id}|${c.lang}`, c)
  return m
})

export const setMap = computed(() => {
  const m = new Map<string, SetRow>()
  for (const s of data.value?.sets ?? []) m.set(`${s.set_id}|${s.lang}`, s)
  return m
})

export const valueCtx = computed(() =>
  makeContext({
    prices: data.value?.prices ?? [],
    manual: data.value?.manual ?? [],
    fx: fx.value,
    conditionFactors: settings.value.condition_factors,
    langFactors: settings.value.lang_factors,
  }),
)

export interface Evaluated {
  item: ItemRow
  card: CardRow | undefined
  r: ItemResult
}

/** Jedes Exemplar mit Wert und Gewinn in der gewählten Währung. */
export const evaluated = computed<Evaluated[]>(() => {
  const ctx = valueCtx.value
  const cur = currency.value
  const cards = cardMap.value
  return (data.value?.items ?? []).map((item) => ({
    item,
    card: cards.get(`${item.card_id}|${item.lang}`),
    r: evaluateItem(ctx, item, cur),
  }))
})

export function setName(setId: string, lang: Lang): string {
  const m = setMap.value
  return m.get(`${setId}|${lang}`)?.name ?? m.get(`${setId}|en`)?.name ?? m.get(`${setId}|de`)?.name ?? setId
}

export function setInfo(setId: string, lang: Lang): SetRow | undefined {
  const m = setMap.value
  return m.get(`${setId}|${lang}`) ?? m.get(`${setId}|en`) ?? m.get(`${setId}|de`)
}

// ---------- Start, Login, Sync ----------

export async function bootstrap(): Promise<void> {
  const lastUser = localStorage.getItem('ct:lastUser')
  if (lastUser) {
    const cached = await idbGet<AppData>(cacheKey(lastUser)).catch(() => undefined)
    if (cached) data.value = cached
  }

  supabase.auth.onAuthStateChange((event, session) => {
    if (event === 'PASSWORD_RECOVERY') {
      auth.value = { status: 'in', userId: session?.user.id, email: session?.user.email, recovery: true }
      // Zum Dialog "Neues Passwort". auth-js hat den Token-Hash schon geleert; location.replace
      // löst (anders als history.replaceState) hashchange aus, also wechselt der Router mit.
      replace('#/einstellungen')
      return
    }
    if (event === 'SIGNED_OUT') {
      auth.value = { status: 'out' }
      return
    }
    if (session && (event === 'SIGNED_IN' || event === 'INITIAL_SESSION' || event === 'TOKEN_REFRESHED')) {
      const wasOffline = !!auth.value.offline
      const changed = auth.value.userId !== session.user.id || auth.value.status !== 'in'
      auth.value = { ...auth.value, status: 'in', userId: session.user.id, email: session.user.email, offline: false }
      if (changed) void onSignedIn(session.user.id)
      else if (wasOffline) void refresh() // offline gestartet, Sitzung jetzt wieder gültig
    }
  })

  const { data: s, error } = await supabase.auth.getSession()
  if (s.session) {
    // onAuthStateChange (INITIAL_SESSION) übernimmt
    if (auth.value.status !== 'in') {
      auth.value = { status: 'in', userId: s.session.user.id, email: s.session.user.email }
      void onSignedIn(s.session.user.id)
    }
  } else if (lastUser && data.value && (!navigator.onLine || error)) {
    // Offline: Sammlung aus dem Cache anzeigen
    auth.value = { status: 'in', userId: lastUser, offline: true }
    syncState.value = { state: 'offline' }
  } else {
    auth.value = { status: 'out' }
  }
}

async function onSignedIn(userId: string): Promise<void> {
  const lastUser = localStorage.getItem('ct:lastUser')
  if (lastUser !== userId) {
    data.value = (await idbGet<AppData>(cacheKey(userId)).catch(() => undefined)) ?? null
    setDetails.value = null
    localStorage.setItem('ct:lastUser', userId)
  }
  await refresh()
}

export async function signIn(email: string, password: string): Promise<string | null> {
  const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
  if (!error) return null
  if (/invalid login/i.test(error.message)) return 'E-Mail oder Passwort falsch.'
  if (/fetch|network/i.test(error.message)) return 'Keine Verbindung. Bist du online?'
  return error.message
}

export async function signOut(): Promise<void> {
  const userId = auth.value.userId
  // Global abmelden; klappt das nicht (z. B. offline), wenigstens auf diesem Gerät –
  // sonst stellt Supabase die Sitzung beim nächsten Netz wieder her.
  const { error } = await supabase.auth.signOut().catch((e: unknown) => ({ error: e }))
  if (error) await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined)
  if (userId) {
    await idbDel(cacheKey(userId)).catch(() => undefined)
    await idbDel(setCacheKey(userId)).catch(() => undefined)
  }
  localStorage.removeItem('ct:lastUser')
  batch(() => {
    data.value = null
    setDetails.value = null
    auth.value = { status: 'out' }
  })
}

export async function resetPassword(email: string): Promise<string | null> {
  const redirectTo = location.origin + location.pathname
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo })
  return error ? error.message : null
}

export async function changePassword(password: string): Promise<string | null> {
  const { error } = await supabase.auth.updateUser({ password })
  if (error) return error.message
  auth.value = { ...auth.value, recovery: false }
  return null
}

let refreshing: Promise<void> | null = null
/** Zählt lokale Änderungen (update()); ein Sync, während dem sich etwas geändert hat, ist veraltet. */
let localRev = 0
let resyncPending = false

export function refresh(): Promise<void> {
  if (!refreshing) {
    refreshing = doRefresh().finally(() => {
      refreshing = null
      if (resyncPending) {
        resyncPending = false
        void refresh()
      }
    })
  }
  return refreshing
}

async function doRefresh(): Promise<void> {
  const userId = auth.value.userId
  if (!userId || auth.value.offline) return
  if (!navigator.onLine) {
    syncState.value = { state: 'offline' }
    return
  }
  syncState.value = { state: 'syncing' }
  const startRev = localRev
  try {
    const [items, cards, prices, manual, settingsRes, sets, fxRows, snapshots, jobRes] = await Promise.all([
      selectAll<ItemRow>('ct_items', '*', ['created_at', 'id']),
      selectAll<CardRow>('ct_my_cards', '*', ['card_id', 'lang']),
      selectAll<PriceRow>('ct_my_prices', '*', ['card_id', 'market', 'variant']),
      selectAll<ManualPriceRow>('ct_manual_prices', '*', ['card_id', 'lang', 'variant']),
      supabase.from('ct_settings').select('*').maybeSingle(),
      selectAll<SetRow>('ct_my_sets', 'set_id,lang,name,serie_id,serie_name,release_date,logo,symbol,official,total,updated_at', ['set_id', 'lang']),
      selectAll<Fx>('ct_fx_rates', 'day,chf,usd', ['day']),
      selectAll<SnapshotRow>('ct_value_snapshots', 'day,value_eur,value_chf,value_usd,invested_eur,invested_chf,invested_usd,items,priced', ['day']),
      supabase.from('ct_job_runs').select('*').eq('job', 'daily').order('started_at', { ascending: false }).limit(1).maybeSingle(),
    ])
    if (settingsRes.error) throw settingsRes.error

    let settingsRow = settingsRes.data as SettingsRow | null
    if (!settingsRow) {
      const { data: created, error } = await supabase.from('ct_settings').upsert({ user_id: userId }).select('*').single()
      if (error) throw error
      settingsRow = created as SettingsRow
    }

    // Noch kein Kurs in der DB (Job lief noch nie) → direkt holen
    let fxHistory = fxRows
    if (fxHistory.length === 0) {
      try {
        fxHistory = [await fetchFx()]
      } catch {
        fxHistory = data.value?.fxHistory ?? []
      }
    }

    const next: AppData = {
      userId,
      items,
      cards,
      prices,
      manual,
      settings: {
        ...settingsRow,
        condition_factors: { ...DEFAULT_CONDITION_FACTORS, ...settingsRow.condition_factors },
        lang_factors: { ...DEFAULT_LANG_FACTORS, ...settingsRow.lang_factors },
      },
      sets,
      fxHistory,
      snapshots,
      lastJob: (jobRes.data as JobRunRow | null) ?? null,
      syncedAt: new Date().toISOString(),
    }
    if (auth.value.status !== 'in' || auth.value.userId !== userId) {
      // Inzwischen abgemeldet oder anderer Nutzer: Daten nicht anzeigen und nicht cachen.
      if (auth.value.status === 'in') resyncPending = true
      else syncState.value = { state: 'idle' }
      return
    }
    if (localRev !== startRev) {
      // Während des Syncs wurde lokal etwas geändert (z. B. Karte erfasst): Die geladenen
      // Daten sind älter und würden die Änderung verschlucken → verwerfen und neu laden.
      resyncPending = true
      return
    }
    data.value = next
    syncState.value = { state: 'idle' }
    await persist()
  } catch (e) {
    const msg = (e as Error).message ?? String(e)
    console.error('Sync fehlgeschlagen', e)
    if (!navigator.onLine || /fetch|network/i.test(msg)) syncState.value = { state: 'offline' }
    else if (/ct_\w+|relation|does not exist|schema cache/i.test(msg))
      syncState.value = { state: 'error', message: 'Datenbank nicht eingerichtet – SQL-Migration ausführen (docs/setup.md).' }
    else syncState.value = { state: 'error', message: msg }
  }
}

async function persist(): Promise<void> {
  const d = data.value
  if (!d) return
  await idbSet(cacheKey(d.userId), d).catch(() => undefined)
}

function update(fn: (d: AppData) => AppData): void {
  const d = data.value
  if (!d) return
  localRev++
  data.value = fn(d)
  void persist()
}

export function requireOnline(): boolean {
  if (!navigator.onLine || auth.value.offline) {
    toast('Offline – Änderungen sind nur online möglich.', 'error')
    return false
  }
  return true
}

// ---------- Wechselkurse ----------

/** Kurs für ein Datum: aus der DB-Historie oder von Frankfurter. */
export async function fxFor(day: string | null): Promise<Fx> {
  const target = day ?? todayISO()
  const hist = data.value?.fxHistory ?? []
  const known = fxForDay(hist, target)
  // Nur verwenden, wenn der Kurs höchstens 4 Tage vor dem Datum liegt (Wochenenden/Feiertage)
  if (known && (Date.parse(target) - Date.parse(known.day)) / 86400_000 <= 4) return known
  try {
    return await fetchFx(target)
  } catch {
    return known ?? fx.value
  }
}

// ---------- Erfassen ----------

export interface AddInput {
  variant: string
  condition: Condition
  count: number
  purchasePrice: number | null
  purchaseCurrency: Currency
  purchaseDate: string | null
  note: string
  photo: Blob | null
}

/** Katalogdaten (Karte, Preise) speichern, damit der Wert sofort stimmt. */
async function saveCatalog(rc: ResolvedCard): Promise<void> {
  const cardRow = toCardRow(rc)
  const priceRows = toPriceRows(rc)
  const [c, p] = await Promise.all([
    supabase.from('ct_cards').upsert(cardRow, { onConflict: 'card_id,lang' }),
    priceRows.length ? supabase.from('ct_prices').upsert(priceRows, { onConflict: 'card_id,market,variant' }) : Promise.resolve({ error: null }),
  ])
  if (c.error) throw c.error
  if (p.error) throw p.error
  update((d) => {
    const cards = d.cards.filter((x) => !(x.card_id === cardRow.card_id && x.lang === cardRow.lang))
    cards.push(cardRow)
    // Frische Zeilen haben keine Werte von vor 7/30 Tagen (kommen aus der View ct_my_prices):
    // die bisherigen übernehmen, sonst verschwindet der Trend bis zum nächsten Sync.
    const old = new Map(d.prices.map((x) => [priceKey(x.card_id, x.market, x.variant), x]))
    const fresh = priceRows.map((r) => {
      const o = old.get(priceKey(r.card_id, r.market, r.variant))
      if (!o) return r
      const { day_7d, cm_trend_7d, tcp_market_7d, day_30d, cm_trend_30d, tcp_market_30d } = o
      return { ...r, day_7d, cm_trend_7d, tcp_market_7d, day_30d, cm_trend_30d, tcp_market_30d }
    })
    const keys = new Set(fresh.map((r) => priceKey(r.card_id, r.market, r.variant)))
    const prices = d.prices.filter((x) => !keys.has(priceKey(x.card_id, x.market, x.variant))).concat(fresh)
    return { ...d, cards, prices }
  })
}

/** Set-Liste anlegen, falls noch unbekannt (für Fortschritt und fehlende Karten). */
async function ensureSet(rc: ResolvedCard): Promise<void> {
  const langs: Lang[] = rc.lang === 'de' ? ['de', 'en'] : [rc.lang]
  const missing = langs.filter((l) => !setMap.value.has(`${rc.setId}|${l}`))
  if (missing.length === 0) return
  const rows: SetRow[] = []
  for (const lang of missing) {
    const s = await tcgdex.set(lang, rc.setId).catch(() => null)
    if (!s) continue
    rows.push({
      set_id: rc.setId,
      lang,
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
  }
  if (!rows.length) return
  const { error } = await supabase.from('ct_sets').upsert(rows, { onConflict: 'set_id,lang' })
  if (error) throw error
  update((d) => ({ ...d, sets: [...d.sets, ...rows.map(({ cards: _cards, ...light }) => light)] }))
  setDetails.value = null // neu laden, wenn der Sets-Tab das nächste Mal offen ist
}

export async function addItems(rc: ResolvedCard, input: AddInput): Promise<ItemRow[] | null> {
  if (!requireOnline()) return null
  const userId = auth.value.userId!
  await saveCatalog(rc)
  const pfx = await fxFor(input.purchaseDate)
  const rows = Array.from({ length: Math.max(1, input.count) }, () => ({
    card_id: rc.cardId,
    lang: rc.lang,
    set_id: rc.setId,
    variant: input.variant,
    condition: input.condition,
    purchase_price: input.purchasePrice,
    purchase_currency: input.purchaseCurrency,
    purchase_date: input.purchaseDate,
    purchase_fx_chf: pfx.chf,
    purchase_fx_usd: pfx.usd,
    note: input.note.trim() || null,
  }))
  const { data: inserted, error } = await supabase.from('ct_items').insert(rows).select('*')
  if (error) throw error
  let items = inserted as ItemRow[]
  if (input.photo && items[0]) {
    // Die Exemplare sind schon gespeichert: ein Fehler beim Foto darf nicht als
    // "Speichern fehlgeschlagen" enden, sonst erfasst man sie nochmals (Duplikate).
    try {
      const path = await uploadPhoto(userId, items[0].id, input.photo)
      const { data: upd, error: e2 } = await supabase.from('ct_items').update({ photo_path: path }).eq('id', items[0].id).select('*').single()
      if (e2) throw e2
      items = [upd as ItemRow, ...items.slice(1)]
    } catch (e) {
      console.warn('Foto konnte nicht gespeichert werden', e)
      toast('Karte gespeichert, aber das Foto nicht – im Kartendetail nochmals versuchen.', 'error')
    }
  }
  update((d) => ({ ...d, items: [...d.items, ...items] }))
  ensureSet(rc).catch((e) => console.warn('Set konnte nicht gespeichert werden', e))
  return items
}

export async function updateItem(id: string, patch: Partial<ItemRow>): Promise<boolean> {
  if (!requireOnline()) return false
  const { data: row, error } = await supabase.from('ct_items').update(patch).eq('id', id).select('*').single()
  if (error) {
    toast(`Speichern fehlgeschlagen: ${error.message}`, 'error')
    return false
  }
  update((d) => ({ ...d, items: d.items.map((i) => (i.id === id ? (row as ItemRow) : i)) }))
  return true
}

export async function sellItem(id: string, price: number, cur: Currency, date: string): Promise<boolean> {
  const sfx = await fxFor(date)
  return updateItem(id, { sale_price: price, sale_currency: cur, sale_date: date, sale_fx_chf: sfx.chf, sale_fx_usd: sfx.usd })
}

export async function unsellItem(id: string): Promise<boolean> {
  return updateItem(id, { sale_price: null, sale_currency: null, sale_date: null, sale_fx_chf: null, sale_fx_usd: null })
}

/** Kaufdaten ändern: Kurs vom (neuen) Kaufdatum übernehmen. */
export async function updatePurchase(item: ItemRow, price: number | null, cur: Currency, date: string | null): Promise<boolean> {
  const day = date ?? item.created_at.slice(0, 10)
  const pfx = date !== item.purchase_date || item.purchase_fx_chf === null ? await fxFor(day) : null
  return updateItem(item.id, {
    purchase_price: price,
    purchase_currency: cur,
    purchase_date: date,
    ...(pfx ? { purchase_fx_chf: pfx.chf, purchase_fx_usd: pfx.usd } : {}),
  })
}

export async function deleteItem(item: ItemRow): Promise<boolean> {
  if (!requireOnline()) return false
  const { error } = await supabase.from('ct_items').delete().eq('id', item.id)
  if (error) {
    toast(`Löschen fehlgeschlagen: ${error.message}`, 'error')
    return false
  }
  if (item.photo_path) await supabase.storage.from(PHOTO_BUCKET).remove([item.photo_path]).catch(() => undefined)
  update((d) => ({ ...d, items: d.items.filter((i) => i.id !== item.id) }))
  return true
}

/** Mehrere Exemplare rückgängig machen (z. B. direkt nach dem Erfassen). */
export async function deleteItems(ids: string[]): Promise<boolean> {
  if (ids.length === 0) return true
  if (!requireOnline()) return false
  const photos = (data.value?.items ?? []).filter((i) => ids.includes(i.id) && i.photo_path).map((i) => i.photo_path!)
  const { error } = await supabase
    .from('ct_items')
    .delete()
    .in('id', ids)
    .then(
      (r) => r,
      (e: unknown) => ({ error: e as Error }),
    )
  if (error) {
    toast(`Rückgängig fehlgeschlagen: ${error.message}`, 'error')
    return false
  }
  if (photos.length) await supabase.storage.from(PHOTO_BUCKET).remove(photos).catch(() => undefined)
  update((d) => ({ ...d, items: d.items.filter((i) => !ids.includes(i.id)) }))
  return true
}

// ---------- Fotos ----------

export async function uploadPhoto(userId: string, itemId: string, blob: Blob): Promise<string> {
  const ext = blob.type === 'image/webp' ? 'webp' : blob.type === 'image/png' ? 'png' : 'jpg'
  const path = `${userId}/${itemId}.${ext}`
  const { error } = await supabase.storage.from(PHOTO_BUCKET).upload(path, blob, { upsert: true, contentType: blob.type, cacheControl: '31536000' })
  if (error) throw error
  photoUrls.delete(path)
  return path
}

export async function setItemPhoto(item: ItemRow, blob: Blob | null): Promise<boolean> {
  if (!requireOnline()) return false
  try {
    if (!blob) {
      if (item.photo_path) await supabase.storage.from(PHOTO_BUCKET).remove([item.photo_path])
      return updateItem(item.id, { photo_path: null })
    }
    const path = await uploadPhoto(auth.value.userId!, item.id, blob)
    if (item.photo_path && item.photo_path !== path) await supabase.storage.from(PHOTO_BUCKET).remove([item.photo_path]).catch(() => undefined)
    return updateItem(item.id, { photo_path: path })
  } catch (e) {
    toast(`Foto-Upload fehlgeschlagen: ${(e as Error).message}`, 'error')
    return false
  }
}

const photoUrls = new Map<string, { url: string; until: number }>()

export async function photoUrl(path: string): Promise<string | null> {
  const hit = photoUrls.get(path)
  if (hit && hit.until > Date.now()) return hit.url
  const { data: d, error } = await supabase.storage.from(PHOTO_BUCKET).createSignedUrl(path, 3600)
  if (error || !d) return null
  photoUrls.set(path, { url: d.signedUrl, until: Date.now() + 50 * 60_000 })
  return d.signedUrl
}

// ---------- Preise ----------

export async function setManualPrice(cardId: string, lang: Lang, variant: string, price: number | null, cur: Currency): Promise<boolean> {
  if (!requireOnline()) return false
  if (price === null) {
    const { error } = await supabase.from('ct_manual_prices').delete().match({ card_id: cardId, lang, variant })
    if (error) {
      toast(error.message, 'error')
      return false
    }
    update((d) => ({ ...d, manual: d.manual.filter((m) => !(m.card_id === cardId && m.lang === lang && m.variant === variant)) }))
    return true
  }
  const row = { card_id: cardId, lang, variant, price, currency: cur }
  const { data: saved, error } = await supabase
    .from('ct_manual_prices')
    .upsert(row, { onConflict: 'user_id,card_id,lang,variant' })
    .select('*')
    .single()
  if (error) {
    toast(error.message, 'error')
    return false
  }
  update((d) => ({
    ...d,
    manual: d.manual.filter((m) => !(m.card_id === cardId && m.lang === lang && m.variant === variant)).concat(saved as ManualPriceRow),
  }))
  return true
}

/** Preise einer Karte sofort von TCGdex holen (statt auf den täglichen Job zu warten). */
export async function refreshCardPrices(cardId: string, lang: Lang): Promise<ResolvedCard | null> {
  if (!requireOnline()) return null
  const rc = await resolveById(lang, cardId)
  if (!rc) return null
  await saveCatalog(rc)
  return rc
}

export function pricesFor(cardId: string, lang: Lang): PriceRow[] {
  const market = marketOf(lang)
  return (data.value?.prices ?? []).filter((p) => p.card_id === cardId && p.market === market)
}

// ---------- Einstellungen ----------

export async function saveSettings(patch: Partial<SettingsRow>): Promise<boolean> {
  if (!requireOnline()) return false // erst prüfen, sonst bliebe die Änderung lokal hängen
  const before = data.value?.settings
  update((d) => ({ ...d, settings: { ...d.settings, ...patch } }))
  const { error } = await supabase.from('ct_settings').upsert({ user_id: auth.value.userId, ...patch })
  if (error) {
    if (before) update((d) => ({ ...d, settings: before }))
    toast(`Einstellungen nicht gespeichert: ${error.message}`, 'error')
    return false
  }
  return true
}

// ---------- Sets (Kartenlisten + Preise, lazy) ----------

let loadingSets: Promise<void> | null = null

export function loadSetDetails(force = false): Promise<void> {
  if (setDetails.value && !force) return Promise.resolve()
  if (!loadingSets) loadingSets = doLoadSetDetails().finally(() => (loadingSets = null))
  return loadingSets
}

async function doLoadSetDetails(): Promise<void> {
  const userId = auth.value.userId
  if (!userId) return
  const cached = await idbGet<{ cards: [string, SetCard[]][]; prices: [string, PriceRow[]][]; loadedAt: string }>(setCacheKey(userId)).catch(() => undefined)
  if (cached && !setDetails.value) {
    setDetails.value = { cards: new Map(cached.cards), prices: new Map(cached.prices), loadedAt: cached.loadedAt }
  }
  if (!navigator.onLine || auth.value.offline) return
  try {
    const [sets, prices] = await Promise.all([
      selectAll<SetRow>('ct_my_sets', 'set_id,lang,cards', ['set_id', 'lang']),
      selectAll<PriceRow>('ct_my_set_prices', '*', ['card_id', 'market', 'variant']),
    ])
    const cards = new Map<string, SetCard[]>()
    for (const s of sets) cards.set(`${s.set_id}|${s.lang}`, s.cards ?? [])
    const byCard = new Map<string, PriceRow[]>()
    for (const p of prices) {
      const k = `${p.card_id}|${p.market}`
      if (!byCard.has(k)) byCard.set(k, [])
      byCard.get(k)!.push(p)
    }
    const loadedAt = new Date().toISOString()
    setDetails.value = { cards, prices: byCard, loadedAt }
    await idbSet(setCacheKey(userId), { cards: [...cards], prices: [...byCard], loadedAt }).catch(() => undefined)
  } catch (e) {
    console.warn('Sets konnten nicht geladen werden', e)
  }
}

// ---------- Export ----------

export function lastJobInfo(): JobRunRow | null {
  return data.value?.lastJob ?? null
}

export async function clearLocalCache(): Promise<void> {
  const userId = auth.value.userId
  if (userId) {
    await idbDel(cacheKey(userId)).catch(() => undefined)
    await idbDel(setCacheKey(userId)).catch(() => undefined)
  }
  if ('caches' in window) {
    for (const k of await caches.keys()) if (k.startsWith('tcgdex')) await caches.delete(k)
  }
  for (const k of Object.keys(localStorage)) if (k.startsWith('ct:setindex:')) localStorage.removeItem(k)
  setDetails.value = null
  await refresh()
}
