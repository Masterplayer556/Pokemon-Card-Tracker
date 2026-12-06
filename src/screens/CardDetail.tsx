import { Fragment } from 'preact'
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { AddForm } from '../components/AddForm'
import { IconCamera, IconChevron, IconRefresh } from '../components/icons'
import { LineChart, type Point } from '../components/LineChart'
import { CardImage, Chips, Cond, Field, Gain, Header, Money, PctBadge, Rarity, Sheet, Spinner, TypeChip } from '../components/ui'
import { isFoil, typeColor } from '../lib/cardinfo'
import { tcgdex, type TcgCard } from '../lib/tcgdex'
import { resolveById, toPriceRows, type ResolvedCard } from '../lib/catalog'
import { formatDate, formatDateTime, formatMoney, parseAmount, todayISO } from '../lib/format'
import { fxForDay } from '../lib/fx'
import { resizeImage } from '../lib/photo'
import {
  convert,
  evaluateItem,
  findManual,
  findPriceRow,
  fromEur,
  makeContext,
  priceTrend,
  rawPrice,
  SOURCE_LABEL,
  type ItemResult,
} from '../lib/pricing'
import { supabase } from '../lib/supabase'
import type { Condition, Currency, HistoryRow, ItemRow, Lang, PriceRow, PsaRow } from '../lib/types'
import { CONDITION_LABEL, CONDITIONS, CURRENCIES, LANG_LABEL, LANG_SHORT, marketOf } from '../lib/types'
import { variantLabel } from '../lib/variants'
import { paths } from '../state/router'
import {
  cardMap,
  currency,
  data,
  deleteItem,
  fx,
  photoUrl,
  pricesFor,
  refreshCardPrices,
  requireOnline,
  sellItem,
  setInfo,
  setItemPhoto,
  setManualPrice,
  settings,
  unsellItem,
  updateItem,
  updatePurchase,
} from '../state/store'
import { toast } from '../state/ui'

/** Zusatzinfos (Typ, KP, Illustrator, Flavortext) direkt von TCGdex – offline aus dem Cache, sonst ausgeblendet. */
function useCardExtra(lang: Lang, cardId: string): TcgCard | null {
  const [extra, setExtra] = useState<TcgCard | null>(null)
  useEffect(() => {
    let cancelled = false
    setExtra(null)
    tcgdex
      .card(lang, cardId)
      .then((c) => !cancelled && setExtra(c))
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [lang, cardId])
  return extra
}

/** Grosses Kartenbild: neigt sich beim Berühren, mit Lichtreflex und Holo-Glanz. */
function TiltCard(props: { image: string | null; name: string; number: string; foil: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const reduced = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches
  const move = (e: PointerEvent) => {
    const el = ref.current
    if (!el || reduced) return
    const r = el.getBoundingClientRect()
    const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width))
    const y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))
    el.style.setProperty('--ry', `${(x - 0.5) * 16}deg`)
    el.style.setProperty('--rx', `${(0.5 - y) * 16}deg`)
    el.style.setProperty('--gx', `${x * 100}%`)
    el.style.setProperty('--gy', `${y * 100}%`)
    el.style.setProperty('--foil-x', `${x * 100}%`)
    el.style.setProperty('--foil-y', `${y * 100}%`)
    el.classList.add('active')
  }
  const reset = () => {
    const el = ref.current
    if (!el) return
    el.classList.remove('active')
    for (const p of ['--rx', '--ry']) el.style.setProperty(p, '0deg')
  }
  return (
    <div class="tilt" ref={ref} onPointerMove={move} onPointerDown={move} onPointerUp={reset} onPointerLeave={reset} onPointerCancel={reset}>
      <CardImage image={props.image} name={props.name} number={props.number} quality="high" eager foil={props.foil}>
        <span class="glare" />
      </CardImage>
    </div>
  )
}

export function CardDetail(props: { lang: Lang; cardId: string }) {
  const { lang, cardId } = props
  const cur = currency.value
  const d = data.value
  const cardRow = cardMap.value.get(`${cardId}|${lang}`)
  const items = useMemo(() => (d?.items ?? []).filter((i) => i.card_id === cardId && i.lang === lang), [d?.items, cardId, lang])
  const [live, setLive] = useState<ResolvedCard | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [editItem, setEditItem] = useState<ItemRow | null>(null)
  const [adding, setAdding] = useState(false)
  const [manualOpen, setManualOpen] = useState(false)
  const extra = useCardExtra(lang, cardId)

  // Karte nicht in der Sammlung → live von TCGdex laden
  useEffect(() => {
    if (cardRow) return
    let cancelled = false
    resolveById(lang, cardId)
      .then((r) => !cancelled && (r ? setLive(r) : setLoadError('Karte nicht gefunden.')))
      .catch(() => !cancelled && setLoadError('Karte konnte nicht geladen werden. Bist du online?'))
    return () => {
      cancelled = true
    }
  }, [cardId, lang, !!cardRow])

  const set = setInfo(cardRow?.set_id ?? live?.setId ?? '', lang)
  const info = cardRow
    ? {
        name: cardRow.name,
        image: cardRow.image,
        localId: cardRow.local_id,
        rarity: cardRow.rarity,
        setId: cardRow.set_id,
        variants: cardRow.variants?.length ? cardRow.variants : [{ key: 'normal', label: variantLabel('normal') }],
        imageLang: cardRow.image_lang,
      }
    : live
      ? { name: live.name, image: live.image, localId: live.localId, rarity: live.rarity, setId: live.setId, variants: live.variants, imageLang: live.imageLang }
      : null
  const setName = set?.name ?? live?.setName ?? info?.setId ?? ''
  const official = set?.official ?? live?.setOfficial ?? null

  const priceRows: PriceRow[] = useMemo(
    () => (cardRow ? pricesFor(cardId, lang) : live ? toPriceRows(live) : []),
    [cardRow, d?.prices, live, cardId, lang],
  )

  const ctx = useMemo(
    () =>
      makeContext({
        prices: priceRows,
        manual: d?.manual ?? [],
        fx: fx.value,
        conditionFactors: settings.value.condition_factors,
        langFactors: settings.value.lang_factors,
      }),
    [priceRows, d?.manual, fx.value, settings.value],
  )

  const [variant, setVariant] = useState<string>(() => items[0]?.variant ?? '')
  const activeVariant = variant || items[0]?.variant || info?.variants[0]?.key || ''

  const results = useMemo(() => items.map((item) => ({ item, r: evaluateItem(ctx, item, cur) })), [items, ctx, cur])
  const ownedResults = results.filter((x) => !x.r.sold)
  const totalValue = ownedResults.reduce((s, x) => s + (x.r.value ?? 0), 0)
  const totalGain = ownedResults.some((x) => x.r.gain !== null) ? ownedResults.reduce((s, x) => s + (x.r.gain ?? 0), 0) : null

  const raw = rawPrice(ctx, cardId, lang, activeVariant)
  const found = findPriceRow(ctx.prices, cardId, lang, activeVariant)
  const row = found?.row
  const trend = priceTrend(raw)
  const manual = findManual(ctx, cardId, lang, activeVariant)
  const langFactor = raw && raw.source !== 'manual' ? (settings.value.lang_factors[lang] ?? 1) : 1

  const rcForAdd: ResolvedCard | null = useMemo(() => {
    if (live) return live
    if (!cardRow) return null
    return {
      cardId,
      lang,
      market: marketOf(lang),
      setId: cardRow.set_id,
      localId: cardRow.local_id,
      name: cardRow.name,
      rarity: cardRow.rarity,
      image: cardRow.image,
      imageLang: (cardRow.image_lang as Lang | null) ?? null,
      setName,
      setOfficial: official,
      setTotal: set?.total ?? null,
      setLogo: set?.logo ?? null,
      variants: info!.variants,
      prices: priceRows.map((p) => ({ ...p })),
    }
  }, [live, cardRow, priceRows, setName])

  const refresh = async () => {
    if (!requireOnline()) return // meldet "Offline" selbst – nicht zusätzlich "Keine Preise gefunden"
    setRefreshing(true)
    try {
      const rc = await refreshCardPrices(cardId, lang)
      if (rc && !cardRow) setLive(rc)
      toast(rc ? 'Preise aktualisiert' : 'Keine Preise gefunden', rc ? 'ok' : 'info')
    } catch (e) {
      toast(`Aktualisieren fehlgeschlagen: ${(e as Error).message}`, 'error')
    } finally {
      setRefreshing(false)
    }
  }

  if (!info) {
    return (
      <>
        <Header title="Karte" backTo={paths.collection()} />
        <div class="page">{loadError ? <div class="empty">{loadError}</div> : <Spinner />}</div>
      </>
    )
  }

  return (
    <>
      <Header title={info.name} backTo={paths.collection()} />
      <div class="page">
        <section class="detail-hero" style={{ '--glow': typeColor(extra?.types?.[0]) ?? 'transparent' } as Record<string, string>}>
          <TiltCard image={info.image} name={info.name} number={info.localId} foil={isFoil(activeVariant)} />
          <div>
            <h2 class="detail-title">{info.name}</h2>
            <div class="detail-meta">
              {set?.symbol ? <img class="set-symbol" src={`${set.symbol}.webp`} alt="" /> : null} {setName} · {info.localId}
              {official ? `/${official}` : ''}
            </div>
            <div class="detail-chips">
              {extra?.types?.map((t) => <TypeChip key={t} type={t} />)}
              {extra?.hp ? <span class="pill">{extra.hp} KP</span> : null}
              {info.rarity ? (
                <span class="pill">
                  <Rarity rarity={info.rarity} />
                </span>
              ) : null}
              <span class="pill">{LANG_LABEL[lang]}</span>
            </div>
            {info.imageLang && info.imageLang !== lang ? (
              <div class="detail-meta small" style={{ marginTop: '6px' }}>
                Bild: {LANG_SHORT[info.imageLang as Lang]}-Version
              </div>
            ) : null}
          </div>
        </section>

        {items.length ? (
          <section class="section">
            <div class="stat-grid">
              <div class="stat">
                <div class="label">Im Besitz</div>
                <div class="value">{ownedResults.length}×</div>
              </div>
              <div class="stat">
                <div class="label">Wert</div>
                <div class="value">
                  <Money value={totalValue} cur={cur} />
                </div>
              </div>
              <div class="stat">
                <div class="label">Gewinn</div>
                <div class="value">
                  <Gain value={totalGain} cur={cur} />
                </div>
              </div>
            </div>
          </section>
        ) : null}

        <section class="section">
          <h2 class="section-title">
            Preis
            <button class="link small row" style={{ gap: '4px' }} onClick={refresh} disabled={refreshing}>
              <IconRefresh width={16} height={16} /> {refreshing ? 'Lädt…' : 'Aktualisieren'}
            </button>
          </h2>
          {info.variants.length > 5 ? (
            <select class="input" style={{ marginBottom: '10px' }} value={activeVariant} onChange={(e) => setVariant(e.currentTarget.value)} aria-label="Variante">
              {info.variants.map((v) => (
                <option key={v.key} value={v.key}>
                  {v.label}
                </option>
              ))}
            </select>
          ) : info.variants.length > 1 ? (
            <div style={{ marginBottom: '10px' }}>
              <Chips value={activeVariant} onChange={setVariant} options={info.variants.map((v) => ({ value: v.key, label: v.label }))} label="Variante" />
            </div>
          ) : null}
          <div class="box stack">
            <div class="row between" style={{ alignItems: 'flex-end' }}>
              <div>
                <div class="small muted">Rohpreis (Near Mint)</div>
                <div style={{ fontSize: '28px', fontWeight: 800 }}>{raw ? formatMoney(fromEur(raw.eur * langFactor, cur, fx.value), cur) : 'kein Preis'}</div>
              </div>
              <div style={{ textAlign: 'right' }}>
                {raw ? (
                  <span class={`pill ${raw.source === 'manual' ? 'manual' : ''}`}>
                    {SOURCE_LABEL[raw.source]}
                    {raw.basis === 'avg30' ? ' Ø 30 T.' : raw.basis === 'trend' ? ' Trend' : ''}
                  </span>
                ) : null}
                {trend ? (
                  <div style={{ marginTop: '4px' }}>
                    <PctBadge pct={trend.pct} title={trend.label} /> <span class="small muted">{trend.label}</span>
                  </div>
                ) : null}
              </div>
            </div>
            {raw && !raw.specific && info.variants.length > 1 ? (
              <div class="notice">Für «{variantLabel(activeVariant)}» liefert die API keinen eigenen Preis – angezeigt wird der allgemeine Kartenpreis.</div>
            ) : null}
            {langFactor !== 1 ? <div class="small muted">inkl. Sprachfaktor {LANG_SHORT[lang]} {Math.round(langFactor * 100)} %</div> : null}
            {!raw ? <div class="small muted">Für diese Karte gibt es keinen API-Preis. Du kannst einen manuellen Preis eintragen.</div> : null}
            <button class="btn small" onClick={() => setManualOpen(true)}>
              {manual ? `Manueller Preis: ${formatMoney(manual.price, manual.currency)} – ändern` : 'Manuellen Preis setzen'}
            </button>
          </div>

          {row ? <MarketBoxes row={row} /> : null}
        </section>

        {cardRow ? <PriceHistory cardId={cardId} lang={lang} variant={activeVariant} source={raw?.source ?? 'cardmarket'} /> : null}

        <section class="section">
          <h2 class="section-title">
            Deine Exemplare <small>{items.length}</small>
          </h2>
          {items.length ? (
            <div class="list">
              {results.map(({ item, r }) => (
                <ItemLine key={item.id} item={item} r={r} cur={cur} onClick={() => setEditItem(item)} />
              ))}
            </div>
          ) : (
            <div class="box small muted">Diese Karte hast du noch nicht.</div>
          )}
          <button class="btn primary block" style={{ marginTop: '12px' }} onClick={() => setAdding(true)} disabled={!rcForAdd}>
            {items.length ? '+ Weiteres Exemplar' : '+ Zur Sammlung hinzufügen'}
          </button>
        </section>

        <PsaSection cardId={cardId} lang={lang} rawEur={raw ? raw.eur * langFactor : null} />

        {extra ? <CardInfo card={extra} /> : null}
      </div>

      <Sheet open={adding} title={`${info.name} hinzufügen`} onClose={() => setAdding(false)}>
        {rcForAdd ? <AddForm rc={rcForAdd} defaults={{ variant: activeVariant }} onAdded={() => setAdding(false)} /> : null}
      </Sheet>
      <ItemSheet item={editItem} variants={info.variants} onClose={() => setEditItem(null)} />
      <ManualPriceSheet
        open={manualOpen}
        onClose={() => setManualOpen(false)}
        cardId={cardId}
        lang={lang}
        variant={activeVariant}
        hasVariants={info.variants.length > 1}
      />
    </>
  )
}

function MarketBoxes(props: { row: PriceRow }) {
  const r = props.row
  const cm: [string, number | null][] = [
    ['Trend', r.cm_trend],
    ['Ø 30 Tage', r.cm_avg30],
    ['Ø 7 Tage', r.cm_avg7],
    ['Ø 1 Tag', r.cm_avg1],
    ['Tiefpreis', r.cm_low],
  ]
  const tcp: [string, number | null][] = [
    ['Market', r.tcp_market],
    ['Low', r.tcp_low],
    ['Mid', r.tcp_mid],
    ['High', r.tcp_high],
  ]
  const has = (l: [string, number | null][]) => l.some(([, v]) => v !== null)
  return (
    <div class="stack" style={{ marginTop: '10px' }}>
      {has(cm) ? (
        <div class="box">
          <div class="row between" style={{ marginBottom: '8px' }}>
            <b>Cardmarket</b>
            <span class="small muted">EUR{r.cm_updated ? ` · ${formatDate(r.cm_updated.slice(0, 10))}` : ''}</span>
          </div>
          <dl class="kv" style={{ margin: '0px' }}>
            {cm
              .filter(([, v]) => v !== null)
              .map(([k, v]) => (
                <Fragment key={k}>
                  <dt>{k}</dt>
                  <dd class="num">{formatMoney(v, 'EUR')}</dd>
                </Fragment>
              ))}
          </dl>
        </div>
      ) : null}
      {has(tcp) ? (
        <div class="box">
          <div class="row between" style={{ marginBottom: '8px' }}>
            <b>TCGplayer</b>
            <span class="small muted">USD{r.tcp_updated ? ` · ${formatDate(r.tcp_updated.slice(0, 10))}` : ''}</span>
          </div>
          <dl class="kv" style={{ margin: '0px' }}>
            {tcp
              .filter(([, v]) => v !== null)
              .map(([k, v]) => (
                <Fragment key={k}>
                  <dt>{k}</dt>
                  <dd class="num">{formatMoney(v, 'USD')}</dd>
                </Fragment>
              ))}
          </dl>
        </div>
      ) : null}
      {r.fetched_at ? <div class="small muted">Abgerufen {formatDateTime(r.fetched_at)}</div> : null}
    </div>
  )
}

function PriceHistory(props: { cardId: string; lang: Lang; variant: string; source: 'cardmarket' | 'tcgplayer' | 'manual' }) {
  const cur = currency.value
  const [rows, setRows] = useState<HistoryRow[] | null>(null)
  const market = marketOf(props.lang)

  useEffect(() => {
    let cancelled = false
    setRows(null)
    supabase
      .from('ct_price_history')
      .select('card_id,market,variant,day,cm_trend,cm_avg1,cm_avg7,cm_avg30,cm_low,tcp_market')
      .eq('card_id', props.cardId)
      .eq('market', market)
      .in('variant', [props.variant, ''])
      .order('day')
      .limit(1000)
      .then(({ data: d }) => !cancelled && setRows((d ?? []) as HistoryRow[]))
    return () => {
      cancelled = true
    }
  }, [props.cardId, market, props.variant])

  const points: Point[] = useMemo(() => {
    if (!rows) return []
    const exact = rows.filter((r) => r.variant === props.variant)
    const use = exact.some((r) => r.cm_trend || r.tcp_market) ? exact : rows.filter((r) => r.variant === '')
    const hist = data.value?.fxHistory ?? []
    const pts: Point[] = []
    for (const r of use) {
      const rate = fxForDay(hist, r.day) ?? fx.value
      const useTcp = props.source === 'tcgplayer' || !r.cm_trend
      const v = useTcp ? r.tcp_market : r.cm_trend
      if (!v) continue
      pts.push({ x: r.day, y: convert(v, useTcp ? 'USD' : 'EUR', cur, rate) })
    }
    return pts
  }, [rows, props.variant, props.source, cur])

  return (
    <section class="section">
      <h2 class="section-title">
        Preisverlauf <small>Rohpreis NM</small>
      </h2>
      {rows === null ? (
        <Spinner />
      ) : points.length >= 2 ? (
        <LineChart points={points} format={(n) => formatMoney(n, cur)} label="Preisverlauf" />
      ) : (
        <div class="box small muted">Der Verlauf füllt sich mit jedem täglichen Preis-Update.</div>
      )}
    </section>
  )
}

function ItemLine(props: { item: ItemRow; r: ItemResult; cur: Currency; onClick: () => void }) {
  const { item, r, cur } = props
  const [thumb, setThumb] = useState<string | null>(null)
  // updated_at: Ein ersetztes Foto hat denselben Pfad ({user}/{item}.webp) – neu laden
  useEffect(() => {
    if (item.photo_path) void photoUrl(item.photo_path).then(setThumb)
    else setThumb(null)
  }, [item.photo_path, item.updated_at])
  return (
    <button class="list-item" onClick={props.onClick}>
      {thumb ? <img class="photo-thumb" src={thumb} alt="Eigenes Foto" loading="lazy" /> : null}
      <div class="grow">
        <div class="title">
          {variantLabel(item.variant)} · <Cond c={item.condition} />
          {r.sold ? (
            <>
              {' '}
              <span class="pill">verkauft</span>
            </>
          ) : null}
        </div>
        <div class="sub">
          {item.purchase_price !== null
            ? `Kauf ${formatMoney(item.purchase_price, item.purchase_currency)}${item.purchase_date ? ` am ${formatDate(item.purchase_date)}` : ''}`
            : 'kein Kaufpreis'}
          {r.sold && item.sale_price !== null ? ` · Verkauf ${formatMoney(item.sale_price, item.sale_currency!)} am ${formatDate(item.sale_date)}` : ''}
        </div>
        {item.note ? <div class="sub ellipsis">{item.note}</div> : null}
      </div>
      <div class="end">
        <div class="num" style={{ fontWeight: 700 }}>
          {r.sold ? formatMoney(r.sale, cur) : formatMoney(r.value, cur)}
        </div>
        <Gain value={r.gain} cur={cur} class="small" />
      </div>
      <IconChevron width={18} height={18} style={{ color: 'var(--faint)', flex: 'none' }} />
    </button>
  )
}

function ItemSheet(props: { item: ItemRow | null; variants: { key: string; label: string }[]; onClose: () => void }) {
  const item = props.item
  const live = item ? (data.value?.items.find((i) => i.id === item.id) ?? item) : null
  const [price, setPrice] = useState('')
  const [pcur, setPcur] = useState<Currency>('CHF')
  const [pdate, setPdate] = useState('')
  const [note, setNote] = useState('')
  const [sellOpen, setSellOpen] = useState(false)
  const [sprice, setSprice] = useState('')
  const [scur, setScur] = useState<Currency>('CHF')
  const [sdate, setSdate] = useState(todayISO())
  const [photo, setPhoto] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!item) return
    setPrice(item.purchase_price !== null ? String(item.purchase_price) : '')
    setPcur(item.purchase_currency)
    setPdate(item.purchase_date ?? '')
    setNote(item.note ?? '')
    setSellOpen(false)
    setSprice('')
    setScur(currency.value)
    setSdate(todayISO())
  }, [item?.id])

  useEffect(() => {
    setPhoto(null)
    if (live?.photo_path) void photoUrl(live.photo_path).then(setPhoto)
  }, [live?.photo_path, live?.updated_at])

  if (!live) return null

  const savePurchase = async () => {
    const amount = price.trim() ? parseAmount(price) : null
    if (price.trim() && amount === null) return toast('Kaufpreis ungültig', 'error')
    setBusy(true)
    const ok = await updatePurchase(live, amount, pcur, pdate || null)
    if (ok && note !== (live.note ?? '')) await updateItem(live.id, { note: note.trim() || null })
    setBusy(false)
    if (ok) toast('Gespeichert')
  }

  const sell = async () => {
    const amount = parseAmount(sprice)
    if (amount === null) return toast('Verkaufspreis eingeben', 'error')
    setBusy(true)
    const ok = await sellItem(live.id, amount, scur, sdate || todayISO())
    setBusy(false)
    if (ok) {
      toast('Als verkauft markiert')
      props.onClose()
    }
  }

  const onPhoto = async (e: Event) => {
    const file = (e.currentTarget as HTMLInputElement).files?.[0]
    if (!file) return
    setBusy(true)
    try {
      const blob = await resizeImage(file)
      if (await setItemPhoto(live, blob)) toast('Foto gespeichert')
    } catch (err) {
      toast(`Foto: ${(err as Error).message}`, 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet open={!!item} title="Exemplar bearbeiten" onClose={props.onClose}>
      <div class="stack">
        <Field label="Variante" group>
          <Chips
            value={live.variant}
            onChange={(v) => void updateItem(live.id, { variant: v })}
            options={(props.variants.some((v) => v.key === live.variant) ? props.variants : [...props.variants, { key: live.variant, label: variantLabel(live.variant) }]).map((v) => ({
              value: v.key,
              label: v.label,
            }))}
          />
        </Field>
        <Field label="Zustand" group>
          <Chips
            value={live.condition}
            onChange={(c: Condition) => void updateItem(live.id, { condition: c })}
            scroll
            options={CONDITIONS.map((c) => ({ value: c, label: <span title={CONDITION_LABEL[c]}>{c}</span> }))}
          />
        </Field>

        <Field label="Kaufpreis">
          <div class="input-group">
            <input class="input" inputMode="decimal" value={price} placeholder="leer = unbekannt" onInput={(e) => setPrice(e.currentTarget.value)} />
            <select class="input" value={pcur} onChange={(e) => setPcur(e.currentTarget.value as Currency)} aria-label="Währung">
              {CURRENCIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </div>
        </Field>
        <Field label="Kaufdatum">
          <input class="input" type="date" max={todayISO()} value={pdate} onInput={(e) => setPdate(e.currentTarget.value)} />
        </Field>
        <Field label="Notiz">
          <input class="input" value={note} onInput={(e) => setNote(e.currentTarget.value)} />
        </Field>
        <button class="btn block" onClick={savePurchase} disabled={busy}>
          Kauf & Notiz speichern
        </button>

        <Field label="Eigenes Foto" group>
          {photo ? <img class="photo-full" src={photo} alt="Eigenes Foto" /> : null}
          <div class="row" style={{ marginTop: '8px' }}>
            <input ref={fileRef} type="file" accept="image/*" capture="environment" class="visually-hidden" onChange={onPhoto} />
            <button class="btn small" onClick={() => fileRef.current?.click()} disabled={busy}>
              <IconCamera width={18} height={18} /> {live.photo_path ? 'Foto ersetzen' : 'Foto aufnehmen'}
            </button>
            {live.photo_path ? (
              <button class="btn small danger" onClick={() => void setItemPhoto(live, null)} disabled={busy}>
                Entfernen
              </button>
            ) : null}
          </div>
        </Field>

        <div class="box stack">
          <b>Verkauf</b>
          {live.sale_date ? (
            <>
              <div>
                Verkauft am {formatDate(live.sale_date)} für {formatMoney(live.sale_price, live.sale_currency!)}
              </div>
              <button class="btn small" onClick={() => void unsellItem(live.id)} disabled={busy}>
                Verkauf rückgängig
              </button>
            </>
          ) : sellOpen ? (
            <>
              <Field label="Verkaufspreis">
                <div class="input-group">
                  <input class="input" inputMode="decimal" value={sprice} onInput={(e) => setSprice(e.currentTarget.value)} autoFocus />
                  <select class="input" value={scur} onChange={(e) => setScur(e.currentTarget.value as Currency)} aria-label="Währung">
                    {CURRENCIES.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </div>
              </Field>
              <Field label="Verkaufsdatum">
                <input class="input" type="date" max={todayISO()} value={sdate} onInput={(e) => setSdate(e.currentTarget.value)} />
              </Field>
              <button class="btn primary block" onClick={sell} disabled={busy}>
                Als verkauft speichern
              </button>
            </>
          ) : (
            <button class="btn block" onClick={() => setSellOpen(true)}>
              Verkauf erfassen
            </button>
          )}
        </div>

        <button
          class="btn block danger"
          disabled={busy}
          onClick={async () => {
            if (!confirm('Dieses Exemplar wirklich löschen? (Für Verkäufe besser "Verkauf erfassen" nutzen.)')) return
            if (await deleteItem(live)) {
              toast('Exemplar gelöscht')
              props.onClose()
            }
          }}
        >
          Exemplar löschen
        </button>
        <div class="small muted center">Erfasst am {formatDate(live.created_at.slice(0, 10))}</div>
      </div>
    </Sheet>
  )
}

function ManualPriceSheet(props: { open: boolean; onClose: () => void; cardId: string; lang: Lang; variant: string; hasVariants: boolean }) {
  const d = data.value
  const [scope, setScope] = useState<'variant' | 'all'>('all')
  const [price, setPrice] = useState('')
  const [cur, setCur] = useState<Currency>(currency.value)
  const key = scope === 'all' ? '' : props.variant
  const existing = d?.manual.find((m) => m.card_id === props.cardId && m.lang === props.lang && m.variant === key)

  useEffect(() => {
    if (!props.open) return
    const specific = d?.manual.find((m) => m.card_id === props.cardId && m.lang === props.lang && m.variant === props.variant && props.variant)
    setScope(specific ? 'variant' : 'all')
  }, [props.open])

  useEffect(() => {
    setPrice(existing ? String(existing.price) : '')
    setCur(existing?.currency ?? currency.value)
  }, [existing?.price, existing?.currency, key, props.open])

  const save = async () => {
    const amount = parseAmount(price)
    if (amount === null) return toast('Preis eingeben', 'error')
    if (await setManualPrice(props.cardId, props.lang, key, amount, cur)) {
      toast('Manueller Preis gespeichert')
      props.onClose()
    }
  }

  return (
    <Sheet open={props.open} title="Manueller Preis" onClose={props.onClose}>
      <div class="stack">
        <p class="small muted" style={{ margin: '0px' }}>
          Wert einer Karte in Near Mint ({LANG_LABEL[props.lang]}). Er ersetzt den API-Preis und ist überall als «manuell» markiert. Der Zustandsfaktor
          wird weiterhin angewendet, der Sprachfaktor nicht.
        </p>
        {props.hasVariants ? (
          <Chips
            value={scope}
            onChange={setScope}
            options={[
              { value: 'all', label: 'Alle Varianten' },
              { value: 'variant', label: `Nur ${variantLabel(props.variant)}` },
            ]}
          />
        ) : null}
        <Field label="Preis">
          <div class="input-group">
            <input class="input" inputMode="decimal" value={price} onInput={(e) => setPrice(e.currentTarget.value)} placeholder="z. B. 15.00" />
            <select class="input" value={cur} onChange={(e) => setCur(e.currentTarget.value as Currency)} aria-label="Währung">
              {CURRENCIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </div>
        </Field>
        <button class="btn primary block" onClick={save}>
          Speichern
        </button>
        {existing ? (
          <button
            class="btn block danger"
            onClick={async () => {
              if (await setManualPrice(props.cardId, props.lang, key, null, cur)) {
                toast('Manueller Preis entfernt')
                props.onClose()
              }
            }}
          >
            Manuellen Preis entfernen
          </button>
        ) : null}
      </div>
    </Sheet>
  )
}

/** PSA-Werte (nach dem Pi-Umzug). Ohne Daten bleibt der Bereich ausgeblendet. */
function PsaSection(props: { cardId: string; lang: Lang; rawEur: number | null }) {
  const cur = currency.value
  const [psa, setPsa] = useState<PsaRow | null>(null)
  const psaMarket = props.lang === 'ja' ? 'ja' : props.lang === 'de' || props.lang === 'en' ? 'intl' : null

  useEffect(() => {
    if (!psaMarket) return
    let cancelled = false
    supabase
      .from('ct_psa_prices')
      .select('*')
      .eq('card_id', props.cardId)
      .eq('market', psaMarket)
      .order('day', { ascending: false })
      .limit(1)
      .maybeSingle()
      .then(({ data: row }) => !cancelled && setPsa((row as PsaRow | null) ?? null))
    return () => {
      cancelled = true
    }
  }, [props.cardId, psaMarket])

  if (!psa) return null
  const f = fx.value
  const toCur = (v: number | null) => (v === null ? null : convert(v, psa.currency, cur, f))
  const raw = props.rawEur !== null ? fromEur(props.rawEur, cur, f) : toCur(psa.raw)
  const grades: [string, number | null][] = [
    ['PSA 8', toCur(psa.psa8)],
    ['PSA 9', toCur(psa.psa9)],
    ['PSA 10', toCur(psa.psa10)],
  ]
  return (
    <section class="section">
      <h2 class="section-title">
        Wert gegradet {props.lang === 'de' ? <span class="pill">≈ EN</span> : null}
        <small>Stand {formatDate(psa.day)}</small>
      </h2>
      <div class="list">
        <div class="list-item">
          <div class="grow title">Rohwert</div>
          <div class="end num">{formatMoney(raw, cur)}</div>
        </div>
        {grades.map(([label, v]) => (
          <div class="list-item" key={label}>
            <div class="grow title">{label}</div>
            <div class="end">
              <div class="num" style={{ fontWeight: 700 }}>
                {formatMoney(v, cur)}
              </div>
              {v !== null && raw !== null ? <Gain value={v - raw} cur={cur} class="small" /> : null}
            </div>
          </div>
        ))}
      </div>
      <div class="small muted" style={{ marginTop: '6px' }}>
        Geschätzte Verkaufspreise aus eBay-Verkäufen ({psa.source}).
        {props.lang === 'de' ? ' Für DE-Karten wird der Wert der englischen Version gezeigt.' : ''}
      </div>
    </section>
  )
}

function CardInfo(props: { card: TcgCard }) {
  const c = props.card
  const rows: [string, string | null | undefined][] = [
    ['Kategorie', c.category],
    ['Stufe', c.stage],
    ['Entwickelt sich aus', c.evolveFrom],
    ['Trainer-Art', c.trainerType],
    ['Energie-Art', c.energyType],
    ['Regulierungszeichen', c.regulationMark],
    ['Illustration', c.illustrator],
  ]
  const shown = rows.filter(([, v]) => v)
  if (!shown.length && !c.description) return null
  return (
    <section class="section">
      <h2 class="section-title">Karteninfo</h2>
      <div class="stack">
        {c.description ? <p class="flavor">«{c.description}»</p> : null}
        {shown.length ? (
          <div class="box">
            <dl class="kv" style={{ margin: 0 }}>
              {shown.map(([k, v]) => (
                <Fragment key={k}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </Fragment>
              ))}
            </dl>
          </div>
        ) : null}
      </div>
    </section>
  )
}
