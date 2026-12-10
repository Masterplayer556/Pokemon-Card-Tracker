// Kleine, wiederverwendbare Bausteine.

import type { ComponentChildren } from 'preact'
import { useEffect, useId, useRef, useState } from 'preact/hooks'
import { cardImage } from '../lib/tcgdex'
import { direction, formatGain, formatMoney, formatPctChange } from '../lib/format'
import { conditionLevel, rarityInfo, typeColor } from '../lib/cardinfo'
import type { Condition, Currency } from '../lib/types'
import { CONDITION_LABEL } from '../lib/types'
import { back } from '../state/router'
import { auth, syncState } from '../state/store'
import { dismissToast, toasts } from '../state/ui'
import { IconBack, IconClose } from './icons'

// ---------- Kopfzeile ----------

/** Pokédex-Linse mit drei LEDs; die Linse pulsiert beim Synchronisieren. */
export function Dex(props: { busy?: boolean }) {
  return (
    <span class="dex" aria-hidden="true">
      <span class={`dex-lens ${props.busy ? 'busy' : ''}`} />
      <span class="dex-led r" />
      <span class="dex-led y" />
      <span class="dex-led g" />
    </span>
  )
}

export function Header(props: { title: string; backTo?: string; right?: ComponentChildren; sub?: ComponentChildren }) {
  const syncing = syncState.value.state === 'syncing'
  return (
    <header class="header">
      <div class="header-row">
        {props.backTo ? (
          <button class="icon-btn" aria-label="Zurück" onClick={() => back(props.backTo!)}>
            <IconBack />
          </button>
        ) : (
          <Dex busy={syncing} />
        )}
        <h1>{props.title}</h1>
        {syncing ? <span class="visually-hidden" role="status">Synchronisiere…</span> : null}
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
  /** Holo-/Reverse-Glanz über dem Bild */
  foil?: boolean
  children?: ComponentChildren
}) {
  const src = cardImage(props.image, props.quality ?? 'low')
  // 0 = mit CORS (damit der Service Worker das Bild offline speichern kann),
  // 1 = ohne CORS (Notlösung, falls der CDN-Header fehlt), 2 = kein Bild
  const [attempt, setAttempt] = useState(0)
  const [loaded, setLoaded] = useState(false)
  const prevSrc = useRef(src)
  useEffect(() => {
    // nur bei echtem Bildwechsel zurücksetzen (sonst überschreibt das ein schon geladenes Bild aus dem Cache)
    if (prevSrc.current === src) return
    prevSrc.current = src
    setAttempt(0)
    setLoaded(false)
  }, [src])
  const showImg = !!src && attempt < 2
  return (
    <div class={`card-img ${loaded || !showImg ? 'ready' : ''}`}>
      {showImg ? (
        <img
          key={attempt}
          src={src}
          alt={props.name}
          loading={props.eager ? 'eager' : 'lazy'}
          decoding="async"
          crossOrigin={attempt === 0 ? 'anonymous' : undefined}
          width={245}
          height={337}
          ref={(el) => {
            // Bild kam schon fertig aus dem Cache → load-Event evtl. bereits vorbei
            if (el && el.complete && el.naturalWidth > 0 && !loaded) setLoaded(true)
          }}
          onLoad={() => setLoaded(true)}
          onError={() => setAttempt((a) => a + 1)}
        />
      ) : (
        <div class="ph">
          <b>{props.name}</b>
          {props.number ? <span>#{props.number}</span> : null}
          <span>kein Bild</span>
        </div>
      )}
      {props.foil && loaded ? <span class="foil" /> : null}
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
          <span class="toast-icon" aria-hidden="true">
            {t.kind === 'error' ? '!' : t.kind === 'info' ? 'i' : '✓'}
          </span>
          <span>{t.text.replace(/^✓\s*/, '')}</span>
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

/**
 * Beschriftetes Formularfeld. Für ein einzelnes Eingabefeld ein <label> (Tipp auf den Text
 * fokussiert das Feld). Mit `group` (Chips, Buttons, Foto) ein <div>: Ein <label> würde jeden
 * Tipp auf die Beschriftung an den ersten Button weitergeben und ihn so auslösen.
 */
export function Field(props: { label: string; children: ComponentChildren; hint?: ComponentChildren; group?: boolean }) {
  const hint = props.hint ? <div class="small muted" style={{ marginTop: '4px' }}>{props.hint}</div> : null
  if (props.group) {
    return (
      <div class="field" role="group" aria-label={props.label}>
        <span>{props.label}</span>
        {props.children}
        {hint}
      </div>
    )
  }
  return (
    <label class="field">
      <span>{props.label}</span>
      {props.children}
      {hint}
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

// ---------- Karten-Details ----------

/** Seltenheit mit Symbol (● häufig, ◆ ungewöhnlich, ★ selten, ★★ ultra, ★★★ secret, P Promo). */
export function Rarity(props: { rarity: string | null | undefined; short?: boolean }) {
  if (!props.rarity) return null
  const info = rarityInfo(props.rarity)
  return (
    <span class={`rarity ${info ? `tier-${info.tier}` : ''}`} title={props.rarity}>
      {info ? <span class="sym">{info.symbol}</span> : null}
      {props.short ? null : <span>{props.rarity}</span>}
    </span>
  )
}

/** Zustand mit kleiner Balkenanzeige (4 Balken = Mint/Near Mint). */
export function Cond(props: { c: Condition }) {
  const level = conditionLevel(props.c)
  return (
    <span class={`cond l${level}`} title={CONDITION_LABEL[props.c]}>
      {props.c}
      <span class="cond-meter" aria-hidden="true">
        {[1, 2, 3, 4].map((i) => (
          <i key={i} class={i <= level ? 'on' : ''} />
        ))}
      </span>
    </span>
  )
}

export function TypeChip(props: { type: string }) {
  return (
    <span class="type-chip" style={{ '--type': typeColor(props.type) ?? undefined } as Record<string, string | undefined>}>
      <span class="type-dot" />
      {props.type}
    </span>
  )
}

/** Fortschrittsring (z. B. Set-Fortschritt). */
export function Ring(props: { value: number; done?: boolean; label?: string }) {
  const r = 20
  const c = 2 * Math.PI * r
  const v = Math.max(0, Math.min(1, props.value))
  const id = useId()
  return (
    <div class={`ring ${props.done ? 'done' : ''}`} role="img" aria-label={props.label ?? `${Math.round(v * 100)} %`}>
      <svg viewBox="0 0 48 48">
        <defs>
          <linearGradient id={`rg${id}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" class="stop-a" />
            <stop offset="1" class="stop-b" />
          </linearGradient>
        </defs>
        <circle class="track" cx="24" cy="24" r={r} fill="none" stroke-width="5" />
        <circle
          class="bar"
          cx="24"
          cy="24"
          r={r}
          fill="none"
          stroke={`url(#rg${id})`}
          stroke-width="5"
          stroke-linecap="round"
          stroke-dasharray={c}
          stroke-dashoffset={c * (1 - v)}
        />
      </svg>
      <span>{props.done ? '✓' : `${Math.round(v * 100)}%`}</span>
    </div>
  )
}

/** Platzhalter-Raster beim Laden. */
export function SkeletonGrid(props: { count?: number }) {
  return (
    <div class="grid" aria-hidden="true">
      {Array.from({ length: props.count ?? 9 }, (_, i) => (
        <div key={i}>
          <div class="card-img" />
          <div class="skeleton" style={{ height: '12px', marginTop: '8px', width: '80%' }} />
          <div class="skeleton" style={{ height: '12px', marginTop: '6px', width: '50%' }} />
        </div>
      ))}
    </div>
  )
}

/** Illustration für leere Zustände: Kartenfächer mit Holo-Karte und Pokédex-Linse. */
export function Illustration() {
  const id = useId()
  return (
    <svg class="illus" viewBox="0 0 160 120" aria-hidden="true">
      <defs>
        <linearGradient id={`ih${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#ff7eb6" />
          <stop offset=".3" stop-color="#ffd166" />
          <stop offset=".55" stop-color="#7ef0c4" />
          <stop offset=".8" stop-color="#69c3ff" />
          <stop offset="1" stop-color="#b18cff" />
        </linearGradient>
        <linearGradient id={`ib${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#4f8dff" />
          <stop offset="1" stop-color="#6d28d9" />
        </linearGradient>
        <radialGradient id={`il${id}`} cx="38%" cy="34%" r="70%">
          <stop offset="0" stop-color="#e6f6ff" />
          <stop offset=".3" stop-color="#7cc8ff" />
          <stop offset="1" stop-color="#1f6fd1" />
        </radialGradient>
      </defs>
      <ellipse cx="80" cy="108" rx="46" ry="6" fill="currentColor" opacity=".25" />
      <g transform="rotate(-14 58 62)">
        <rect x="32" y="24" width="52" height="74" rx="7" fill="var(--card)" />
        <rect x="36" y="28" width="44" height="66" rx="4" fill={`url(#ib${id})`} />
        <circle cx="58" cy="61" r="12" fill="none" stroke="#fff" stroke-opacity=".4" stroke-width="3" />
      </g>
      <g transform="rotate(9 96 58)">
        <rect x="66" y="16" width="60" height="84" rx="8" fill="var(--card)" stroke="var(--border)" />
        <rect x="71" y="21" width="50" height="46" rx="4" fill={`url(#ih${id})`} />
        <circle cx="96" cy="44" r="14" fill="#fff" />
        <circle cx="96" cy="44" r="11" fill={`url(#il${id})`} />
        <ellipse cx="92" cy="40" rx="3.5" ry="2.4" fill="#fff" opacity=".85" />
        <rect x="72" y="74" width="34" height="5" rx="2.5" fill="var(--surface-3)" />
        <rect x="72" y="84" width="22" height="5" rx="2.5" fill="var(--surface-3)" />
      </g>
      <path d="M136 22c1 5 3 7 8 8-5 1-7 3-8 8-1-5-3-7-8-8 5-1 7-3 8-8z" fill="#ffc21a" />
      <path d="M24 72c.8 3.5 2 4.7 5.5 5.5-3.5.8-4.7 2-5.5 5.5-.8-3.5-2-4.7-5.5-5.5 3.5-.8 4.7-2 5.5-5.5z" fill="var(--red)" opacity=".7" />
      <circle cx="140" cy="88" r="3" fill="var(--blue)" opacity=".6" />
    </svg>
  )
}

// ---------- Kennzahlen ----------

export type Tone = 'red' | 'blue' | 'violet' | 'gold' | 'green' | 'teal' | 'loss'

/** Kennzahl-Kachel mit farbigem Symbol. */
export function Stat(props: { label: string; value: ComponentChildren; icon?: ComponentChildren; tone?: Tone }) {
  return (
    <div class={`stat ${props.icon ? 'has-icon' : ''} tone-${props.tone ?? 'red'}`}>
      {props.icon ? (
        <span class="stat-icon" aria-hidden="true">
          {props.icon}
        </span>
      ) : null}
      <div class="stat-body">
        <div class="label">{props.label}</div>
        <div class="value">{props.value}</div>
      </div>
    </div>
  )
}

/** Kleine Verlaufslinie ohne Achsen (z. B. im Gesamtwert-Kasten). */
export function Sparkline(props: { values: number[]; class?: string }) {
  const id = useId()
  const v = props.values
  if (v.length < 2) return null
  const min = Math.min(...v)
  const max = Math.max(...v)
  const w = 100
  const h = 30
  const pts = v.map((y, i) => [(i / (v.length - 1)) * w, h - 2 - ((y - min) / (max - min || 1)) * (h - 4)] as const)
  const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(2)},${y.toFixed(2)}`).join('')
  const area = `${line}L${w},${h}L0,${h}Z`
  return (
    <svg class={`sparkline ${props.class ?? ''}`} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id={`sp${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="currentColor" stop-opacity=".35" />
          <stop offset="1" stop-color="currentColor" stop-opacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#sp${id})`} />
      <path d={line} fill="none" stroke="currentColor" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round" />
    </svg>
  )
}
