// Bestätigen & Speichern einer Karte – gemeinsam für Suche, Schnellerfassung,
// Kartendetail und (Version 2) Kamera-Scan.

import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import type { ResolvedCard } from '../lib/catalog'
import { formatMoney, parseAmount, todayISO } from '../lib/format'
import { resizeImage } from '../lib/photo'
import { fromEur, rawPriceFromRow, SOURCE_LABEL } from '../lib/pricing'
import type { Condition, Currency, ItemRow, PriceRow } from '../lib/types'
import { CONDITION_LABEL, CONDITIONS, CURRENCIES, LANG_SHORT } from '../lib/types'
import { variantClass } from '../lib/variants'
import { addItems, currency, deleteItems, fx, settings, type AddInput } from '../state/store'
import { toast } from '../state/ui'
import { IconCamera } from './icons'
import { Chips, Field, Stepper } from './ui'

export interface AddDefaults {
  variant?: string
  condition?: Condition
  currency?: Currency
}

/** Bevorzugte Variante: gleiche wie zuletzt, sonst gleiche Art (z. B. Reverse), sonst die erste. */
export function pickVariant(rc: ResolvedCard, preferred?: string): string {
  const keys = rc.variants.map((v) => v.key)
  if (preferred && keys.includes(preferred)) return preferred
  if (preferred) {
    const cls = variantClass(preferred)
    const same = keys.find((k) => variantClass(k) === cls)
    if (same) return same
  }
  return keys[0] ?? 'normal'
}

export function AddForm(props: {
  rc: ResolvedCard
  defaults?: AddDefaults
  compact?: boolean
  onAdded?: (items: ItemRow[], input: AddInput) => void
}) {
  const { rc } = props
  const cur = currency.value
  const [variant, setVariant] = useState(() => pickVariant(rc, props.defaults?.variant))
  const [condition, setCondition] = useState<Condition>(props.defaults?.condition ?? 'NM')
  const [count, setCount] = useState(1)
  const [more, setMore] = useState(!props.compact)
  const [price, setPrice] = useState('')
  const [pcur, setPcur] = useState<Currency>(props.defaults?.currency ?? cur)
  const [date, setDate] = useState('')
  const [note, setNote] = useState('')
  const [photo, setPhoto] = useState<Blob | null>(null)
  const [photoPreview, setPhotoPreview] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  // Neue Karte (Schnellerfassung) → Variante neu wählen, Rest behalten
  useEffect(() => {
    setVariant(pickVariant(rc, props.defaults?.variant ?? variant))
    setCount(1)
    setPrice('')
    setNote('')
    setPhoto(null)
    setPhotoPreview(null)
    setError(null)
  }, [rc.cardId, rc.lang])

  useEffect(() => () => (photoPreview ? URL.revokeObjectURL(photoPreview) : undefined), [photoPreview])

  const preview = useMemo(() => {
    const rows = new Map(rc.prices.map((p) => [p.variant, p]))
    const row = rows.get(variant)
    const general = rows.get('')
    const use = row && (row.cm_trend || row.tcp_market || row.cm_avg30) ? { r: row, specific: row.specific } : general ? { r: general, specific: false } : null
    if (!use) return null
    const pr = { ...use.r, card_id: rc.cardId, market: rc.market, set_id: rc.setId } as PriceRow
    const raw = rawPriceFromRow(pr, use.specific, fx.value)
    if (!raw) return null
    const s = settings.value
    const eur = raw.eur * (s.condition_factors[condition] ?? 1) * (s.lang_factors[rc.lang] ?? 1)
    return { value: fromEur(eur, cur, fx.value), source: raw.source, specific: raw.specific }
  }, [rc, variant, condition, cur, fx.value, settings.value])

  const onPhoto = async (e: Event) => {
    const file = (e.currentTarget as HTMLInputElement).files?.[0]
    if (!file) return
    try {
      const blob = await resizeImage(file)
      setPhoto(blob)
      setPhotoPreview(URL.createObjectURL(blob))
    } catch (err) {
      setError(`Foto: ${(err as Error).message}`)
    }
  }

  const submit = async (e?: Event) => {
    e?.preventDefault()
    const amount = price.trim() ? parseAmount(price) : null
    if (price.trim() && amount === null) {
      setError('Kaufpreis ungültig.')
      return
    }
    setBusy(true)
    setError(null)
    const input: AddInput = {
      variant,
      condition,
      count,
      purchasePrice: amount,
      purchaseCurrency: pcur,
      purchaseDate: date || null,
      note,
      photo,
    }
    try {
      const items = await addItems(rc, input)
      if (items) {
        const ids = items.map((i) => i.id)
        toast(`✓ ${rc.name}${items.length > 1 ? ` ×${items.length}` : ''} hinzugefügt`, 'ok', {
          label: 'Rückgängig',
          run: () => void deleteItems(ids).then((ok) => ok && toast('Rückgängig gemacht', 'info')),
        })
        props.onAdded?.(items, input)
      }
    } catch (err) {
      setError(`Speichern fehlgeschlagen: ${(err as Error).message}`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form class="stack" onSubmit={submit}>
      <Field label="Variante" group>
        <Chips value={variant} onChange={setVariant} options={rc.variants.map((v) => ({ value: v.key, label: v.label }))} label="Variante" />
      </Field>
      <Field label="Zustand" group>
        <Chips
          value={condition}
          onChange={setCondition}
          scroll
          label="Zustand"
          options={CONDITIONS.map((c) => ({ value: c, label: <span title={CONDITION_LABEL[c]}>{c}</span> }))}
        />
      </Field>

      <div class="box row between">
        <span class="small muted">
          Wert {CONDITION_LABEL[condition]} · {LANG_SHORT[rc.lang]}
          {preview ? ` · ${SOURCE_LABEL[preview.source]}` : ''}
        </span>
        <b class="num">{preview ? formatMoney(preview.value, cur) : 'kein Preis'}</b>
      </div>
      {preview && !preview.specific && rc.variants.length > 1 ? (
        <div class="notice">Für diese Variante gibt es keinen eigenen Preis – der allgemeine Kartenpreis wird verwendet.</div>
      ) : null}

      {more ? (
        <>
          <Field label="Kaufpreis (optional)">
            <div class="input-group">
              <input
                class="input"
                inputMode="decimal"
                placeholder="z. B. 12.50"
                value={price}
                onInput={(e) => setPrice(e.currentTarget.value)}
              />
              <select class="input" value={pcur} onChange={(e) => setPcur(e.currentTarget.value as Currency)} aria-label="Währung">
                {CURRENCIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </div>
          </Field>
          <Field label="Kaufdatum (optional)" hint="Leer lassen, wenn unbekannt – dann gilt der Wechselkurs von heute.">
            <input class="input" type="date" max={todayISO()} value={date} onInput={(e) => setDate(e.currentTarget.value)} />
          </Field>
          <Field label="Notiz (optional)">
            <input class="input" value={note} onInput={(e) => setNote(e.currentTarget.value)} placeholder="z. B. aus Booster, Tausch mit …" />
          </Field>
          <div class="row between">
            <div class="row">
              <input ref={fileRef} type="file" accept="image/*" capture="environment" class="visually-hidden" onChange={onPhoto} />
              <button type="button" class="btn small" onClick={() => fileRef.current?.click()}>
                <IconCamera width={18} height={18} /> {photo ? 'Foto ersetzen' : 'Eigenes Foto'}
              </button>
              {photoPreview ? <img src={photoPreview} class="photo-thumb" alt="Eigenes Foto" /> : null}
            </div>
            <div class="row">
              <span class="small muted">Anzahl</span>
              <Stepper value={count} onChange={setCount} />
            </div>
          </div>
        </>
      ) : (
        <button type="button" class="link small" style={{ textAlign: 'left' }} onClick={() => setMore(true)}>
          + Kaufpreis, Datum, Notiz, Foto, Anzahl
        </button>
      )}

      {error ? <div class="form-error">{error}</div> : null}
      <button class="btn primary block big" disabled={busy}>
        {busy ? 'Speichere…' : count > 1 ? `${count} Exemplare hinzufügen` : 'Hinzufügen'}
      </button>
    </form>
  )
}
