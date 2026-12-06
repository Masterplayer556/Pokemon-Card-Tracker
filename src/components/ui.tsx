// Kleine, wiederverwendbare Bausteine.

import type { ComponentChildren } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { cardImage } from '../lib/tcgdex'
import { direction, formatGain, formatMoney, formatPctChange } from '../lib/format'
import type { Currency } from '../lib/types'
import { back } from '../state/router'
import { auth, syncState } from '../state/store'
import { dismissToast, toasts } from '../state/ui'
import { IconBack, IconClose } from './icons'

// ---------- Kopfzeile ----------

export function Header(props: { title: string; backTo?: string; right?: ComponentChildren; sub?: ComponentChildren }) {
  const syncing = syncState.value.state === 'syncing'
  return (
    <header class="header">
      <div class="header-row">
        {props.backTo ? (
          <button class="icon-btn" aria-label="Zurück" onClick={() => back(props.backTo!)}>
            <IconBack />
          </button>
        ) : null}
        <h1>{props.title}</h1>
        {syncing ? <span class="sync-dot" title="Synchronisiere…" aria-label="Synchronisiere" /> : null}
        {props.right}
      </div>
      {props.sub ? <div class="header-sub">{props.sub}</div> : null}
      <Banner />
    </header>
  )
}

function Banner() {
  const s = syncState.value
  if (auth.value.offline || s.state === 'offline') return <div class="banner">Offline – du siehst den zuletzt gespeicherten Stand.</div>
  if (s.state === 'error') return <div class="banner error">Synchronisieren fehlgeschlagen: {s.message}</div>
  return null
}

// ---------- Kartenbild ----------

export function CardImage(props: {
  image: string | null | undefined
  name: string
  number?: string
  quality?: 'low' | 'high'
  eager?: boolean
  children?: ComponentChildren
}) {
  const src = cardImage(props.image, props.quality ?? 'low')
  // 0 = mit CORS (damit der Service Worker das Bild offline speichern kann),
  // 1 = ohne CORS (Notlösung, falls der CDN-Header fehlt), 2 = kein Bild
  const [attempt, setAttempt] = useState(0)
  useEffect(() => setAttempt(0), [src])
  return (
    <div class="card-img">
      {src && attempt < 2 ? (
        <img
          key={attempt}
          src={src}
          alt={props.name}
          loading={props.eager ? 'eager' : 'lazy'}
          decoding="async"
          crossOrigin={attempt === 0 ? 'anonymous' : undefined}
          width={245}
          height={337}
          onError={() => setAttempt((a) => a + 1)}
        />
      ) : (
        <div class="ph">
          <b>{props.name}</b>
          {props.number ? <span>#{props.number}</span> : null}
          <span>kein Bild</span>
        </div>
      )}
      {props.children}
    </div>
  )
}

// ---------- Beträge ----------

export function Money(props: { value: number | null | undefined; cur: Currency; class?: string }) {
  return <span class={`num ${props.class ?? ''}`}>{formatMoney(props.value, props.cur)}</span>
}

/** Gewinn grün mit ▲, Verlust mit ▼ und Minuszeichen. */
export function Gain(props: { value: number | null | undefined; cur: Currency; pct?: number | null; class?: string }) {
  if (props.value === null || props.value === undefined) return <span class="flat">–</span>
  const d = direction(props.value)
  const cls = d === 'up' ? 'gain' : d === 'down' ? 'loss' : 'flat'
  return (
    <span class={`num ${cls} ${props.class ?? ''}`}>
      {formatGain(props.value, props.cur)}
      {props.pct !== undefined && props.pct !== null ? ` (${formatPctChange(props.pct).replace(/^[▲▼●] /, '')})` : ''}
    </span>
  )
}

export function PctBadge(props: { pct: number | null | undefined; title?: string }) {
  if (props.pct === null || props.pct === undefined || !Number.isFinite(props.pct)) return null
  const d = direction(props.pct, 0.0005)
  const cls = d === 'up' ? 'gain' : d === 'down' ? 'loss' : ''
  return (
    <span class={`pill ${cls}`} title={props.title}>
      {formatPctChange(props.pct)}
    </span>
  )
}

// ---------- Auswahl ----------

export function Chips<T extends string>(props: {
  options: { value: T; label: ComponentChildren }[]
  value: T | null
  onChange: (v: T) => void
  scroll?: boolean
  label?: string
}) {
  return (
    <div class={`chips ${props.scroll ? 'scroll' : ''}`} role="radiogroup" aria-label={props.label}>
      {props.options.map((o) => (
        <button
          type="button"
          key={o.value}
          role="radio"
          aria-checked={props.value === o.value}
          class={`chip ${props.value === o.value ? 'active' : ''}`}
          onClick={() => props.onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Segmented<T extends string>(props: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div class="segmented" role="tablist">
      {props.options.map((o) => (
        <button
          type="button"
          key={o.value}
          role="tab"
          aria-selected={props.value === o.value}
          class={props.value === o.value ? 'active' : ''}
          onClick={() => props.onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

// ---------- Bottom Sheet ----------

export function Sheet(props: { open: boolean; title: string; onClose: () => void; children: ComponentChildren }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!props.open) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && props.onClose()
    window.addEventListener('keydown', onKey)
    ref.current?.focus()
    return () => {
      document.body.style.overflow = prev
      window.removeEventListener('keydown', onKey)
    }
  }, [props.open])
  if (!props.open) return null
  return (
    <>
      <div class="sheet-backdrop" onClick={props.onClose} />
      <div class="sheet" role="dialog" aria-modal="true" aria-label={props.title} ref={ref} tabIndex={-1}>
        <div class="sheet-head">
          <h2>{props.title}</h2>
          <button class="icon-btn" aria-label="Schliessen" onClick={props.onClose}>
            <IconClose />
          </button>
        </div>
        <div class="sheet-body">{props.children}</div>
      </div>
    </>
  )
}

// ---------- Toasts ----------

export function Toasts() {
  return (
    <div class="toasts" aria-live="polite">
      {toasts.value.map((t) => (
        <div key={t.id} class={`toast ${t.kind}`} onClick={() => !t.action && dismissToast(t.id)}>
          <span>{t.text}</span>
          {t.action ? (
            <button
              onClick={() => {
                t.action!.run()
                dismissToast(t.id)
              }}
            >
              {t.action.label}
            </button>
          ) : null}
        </div>
      ))}
    </div>
  )
}

export function Spinner() {
  return <div class="spinner" role="status" aria-label="Lädt" />
}

export function Field(props: { label: string; children: ComponentChildren; hint?: ComponentChildren }) {
  return (
    <label class="field">
      <span>{props.label}</span>
      {props.children}
      {props.hint ? <div class="small muted" style={{ marginTop: '4px' }}>{props.hint}</div> : null}
    </label>
  )
}

export function Stepper(props: { value: number; min?: number; max?: number; onChange: (n: number) => void }) {
  const min = props.min ?? 1
  const max = props.max ?? 99
  return (
    <div class="stepper">
      <button type="button" aria-label="Weniger" onClick={() => props.onChange(Math.max(min, props.value - 1))}>
        −
      </button>
      <span class="num">{props.value}</span>
      <button type="button" aria-label="Mehr" onClick={() => props.onChange(Math.min(max, props.value + 1))}>
        +
      </button>
    </div>
  )
}


