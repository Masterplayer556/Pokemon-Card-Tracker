import { useMemo, useState } from 'preact/hooks'
import { IconFilter, IconSearch } from '../components/icons'
import { CardImage, Chips, Field, Header, Illustration, Sheet, SkeletonGrid } from '../components/ui'
import { isFoil, rarityInfo } from '../lib/cardinfo'
import { compareLocalId } from '../lib/cardnumber'
import { direction, formatMoney, formatPctChange, isoInZurich } from '../lib/format'
import { priceTrend } from '../lib/pricing'
import type { CardRow, Condition, Lang } from '../lib/types'
import { CONDITION_LABEL, CONDITIONS, LANG_LABEL, LANG_SHORT, LANGS } from '../lib/types'
import { variantClass } from '../lib/variants'
import { go, paths } from '../state/router'
import { currency, data, evaluated, setName, type Evaluated } from '../state/store'
import { loadPref, savePref } from '../state/ui'

type VClass = '' | 'normal' | 'holo' | 'reverse' | 'first' | 'other'
type Sort = 'value' | 'gain' | 'name' | 'number' | 'date'

interface Filters {
  set: string
  lang: Lang | ''
  vclass: VClass
  cond: Condition | ''
  status: 'owned' | 'sold' | 'all'
  sort: Sort
}

const DEFAULT_FILTERS: Filters = { set: '', lang: '', vclass: '', cond: '', status: 'owned', sort: 'value' }

const VCLASS_LABEL: Record<Exclude<VClass, ''>, string> = {
  normal: 'Normal',
  holo: 'Holo',
  reverse: 'Reverse Holo',
  first: '1. Edition',
  other: 'Andere',
}

const SORT_LABEL: Record<Sort, string> = {
  value: 'Wert',
  gain: 'Gewinn',
  name: 'Name',
  number: 'Nummer',
  date: 'Datum',
}

interface Group {
  key: string
  cardId: string
  lang: Lang
  setId: string
  card: CardRow | undefined
  items: Evaluated[]
  value: number | null
  gain: number | null
  sale: number | null
  latest: string
  trend: number | null
}

export function Collection() {
  const cur = currency.value
  const ev = evaluated.value
  const [q, setQ] = useState('')
  const [f, setF] = useState<Filters>(() => loadPref('collection', DEFAULT_FILTERS))
  const [sheet, setSheet] = useState(false)

  const update = (patch: Partial<Filters>) => {
    const next = { ...f, ...patch }
    setF(next)
    savePref('collection', next)
  }

  const setOptions = useMemo(() => {
    const seen = new Map<string, string>()
    for (const e of ev) if (!seen.has(e.item.set_id)) seen.set(e.item.set_id, setName(e.item.set_id, e.item.lang))
    return [...seen].sort((a, b) => a[1].localeCompare(b[1], 'de'))
  }, [ev, data.value?.sets])

  const groups = useMemo(() => {
    const needle = q.trim().toLowerCase()
    const map = new Map<string, Group>()
    for (const e of ev) {
      const { item, card, r } = e
      if (f.status === 'owned' && r.sold) continue
      if (f.status === 'sold' && !r.sold) continue
      if (f.set && item.set_id !== f.set) continue
      if (f.lang && item.lang !== f.lang) continue
      if (f.cond && item.condition !== f.cond) continue
      if (f.vclass && variantClass(item.variant) !== f.vclass) continue
      if (needle) {
        const hay = `${card?.name ?? ''} ${setName(item.set_id, item.lang)} ${card?.local_id ?? ''} ${item.card_id} ${item.note ?? ''}`.toLowerCase()
        if (!hay.includes(needle)) continue
      }
      const key = `${item.card_id}|${item.lang}`
      let g = map.get(key)
      if (!g) {
        const t = priceTrend(r.raw)
        g = {
          key,
          cardId: item.card_id,
          lang: item.lang,
          setId: item.set_id,
          card,
          items: [],
          value: null,
          gain: null,
          sale: null,
          latest: '',
          trend: t && t.basis === 'history' ? t.pct : null,
        }
        map.set(key, g)
      }
      g.items.push(e)
      if (r.value !== null) g.value = (g.value ?? 0) + r.value
      if (r.gain !== null) g.gain = (g.gain ?? 0) + r.gain
      if (r.sale !== null) g.sale = (g.sale ?? 0) + r.sale
      // Einheitlicher Schlüssel pro Exemplar: Kaufdatum (sonst Erfassungstag) und bei
      // gleichem Tag die Erfassungszeit. Vorher wurden Kauf- und Erfassungsdatum gemischt.
      const d = `${item.purchase_date ?? isoInZurich(new Date(item.created_at))}|${item.created_at}`
      if (d > g.latest) g.latest = d
    }
    const list = [...map.values()]
    const byName = (a: Group, b: Group) => (a.card?.name ?? a.cardId).localeCompare(b.card?.name ?? b.cardId, 'de')
    switch (f.sort) {
      case 'value':
        list.sort((a, b) => (b.value ?? b.sale ?? -1) - (a.value ?? a.sale ?? -1) || byName(a, b))
        break
      case 'gain':
        list.sort((a, b) => (b.gain ?? -Infinity) - (a.gain ?? -Infinity) || byName(a, b))
        break
      case 'name':
        list.sort(byName)
        break
      case 'number':
        list.sort((a, b) => a.setId.localeCompare(b.setId) || compareLocalId(a.card?.local_id ?? '', b.card?.local_id ?? ''))
        break
      case 'date':
        list.sort((a, b) => b.latest.localeCompare(a.latest))
        break
    }
    return list
  }, [ev, f, q])

  const totals = useMemo(() => {
    let count = 0
    let value = 0
    for (const g of groups) {
      count += g.items.length
      // "Alle": Wert im Besitz plus Erlös der verkauften Exemplare (wie die Kacheln)
      value += f.status === 'sold' ? (g.sale ?? 0) : f.status === 'all' ? (g.value ?? 0) + (g.sale ?? 0) : (g.value ?? 0)
    }
    return { count, value }
  }, [groups, f.status])

  const active: { label: string; clear: Partial<Filters> }[] = []
  if (f.set) active.push({ label: setOptions.find(([id]) => id === f.set)?.[1] ?? f.set, clear: { set: '' } })
  if (f.lang) active.push({ label: LANG_SHORT[f.lang], clear: { lang: '' } })
  if (f.vclass) active.push({ label: VCLASS_LABEL[f.vclass], clear: { vclass: '' } })
  if (f.cond) active.push({ label: f.cond, clear: { cond: '' } })
  if (f.status !== 'owned') active.push({ label: f.status === 'sold' ? 'Verkauft' : 'Alle inkl. verkauft', clear: { status: 'owned' } })

  return (
    <>
      <Header
        title="Sammlung"
        right={
          <button class="icon-btn" aria-label="Filter und Sortierung" onClick={() => setSheet(true)}>
            <IconFilter />
          </button>
        }
      />
      <div class="page">
        <div class="search">
          <IconSearch />
          <input
            class="input"
            type="search"
            placeholder="Name, Set oder Nummer"
            value={q}
            onInput={(e) => setQ(e.currentTarget.value)}
            aria-label="Sammlung durchsuchen"
          />
        </div>
        <div class="chips scroll" style={{ margin: '12px -16px 4px' }} role="radiogroup" aria-label="Sortierung">
          {(Object.keys(SORT_LABEL) as Sort[]).map((s) => (
            <button
              key={s}
              role="radio"
              aria-checked={f.sort === s}
              class={`chip sm ${f.sort === s ? 'active' : ''}`}
              onClick={() => update({ sort: s })}
            >
              {SORT_LABEL[s]}
            </button>
          ))}
        </div>
        <div class="row between" style={{ margin: '10px 0 12px' }}>
          <span class="small muted">
            {groups.length} {groups.length === 1 ? 'Karte' : 'Karten'} · {totals.count} {totals.count === 1 ? 'Exemplar' : 'Exemplare'}
          </span>
          <b class="num">{formatMoney(totals.value, cur)}</b>
        </div>
        {active.length ? (
          <div class="chips scroll" style={{ marginBottom: '12px' }}>
            {active.map((a) => (
              <button key={a.label} class="chip active" onClick={() => update(a.clear)} aria-label={`Filter ${a.label} entfernen`}>
                {a.label} ✕
              </button>
            ))}
          </div>
        ) : null}

        {!data.value ? (
          <SkeletonGrid />
        ) : groups.length === 0 ? (
          <div class="empty">
            <Illustration />
            {ev.length === 0 ? (
              <>
                <h2>Noch keine Karten</h2>
                <p>Füge deine ersten Karten hinzu.</p>
                <a class="btn primary" style={{ marginTop: '16px' }} href={paths.add('quick')}>
                  Karten hinzufügen
                </a>
              </>
            ) : (
              <>
                <h2>Nichts gefunden</h2>
                <p>Passe Suche oder Filter an.</p>
              </>
            )}
          </div>
        ) : (
          <div class="grid">
            {groups.map((g) => (
              <Tile key={g.key} g={g} status={f.status} />
            ))}
          </div>
        )}
      </div>

      <Sheet open={sheet} title="Filter & Sortierung" onClose={() => setSheet(false)}>
        <div class="stack">
          <Field label="Sortieren nach" group>
            <Chips
              value={f.sort}
              onChange={(v) => update({ sort: v })}
              options={(Object.keys(SORT_LABEL) as Sort[]).map((s) => ({ value: s, label: SORT_LABEL[s] }))}
            />
          </Field>
          <Field label="Status" group>
            <Chips
              value={f.status}
              onChange={(v) => update({ status: v })}
              options={[
                { value: 'owned', label: 'Im Besitz' },
                { value: 'sold', label: 'Verkauft' },
                { value: 'all', label: 'Alle' },
              ]}
            />
          </Field>
          <Field label="Set">
            <select class="input" value={f.set} onChange={(e) => update({ set: e.currentTarget.value })}>
              <option value="">Alle Sets</option>
              {setOptions.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Sprache">
            <select class="input" value={f.lang} onChange={(e) => update({ lang: e.currentTarget.value as Lang | '' })}>
              <option value="">Alle Sprachen</option>
              {LANGS.map((l) => (
                <option key={l} value={l}>
                  {LANG_LABEL[l]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Variante">
            <select class="input" value={f.vclass} onChange={(e) => update({ vclass: e.currentTarget.value as VClass })}>
              <option value="">Alle Varianten</option>
              {(Object.keys(VCLASS_LABEL) as Exclude<VClass, ''>[]).map((v) => (
                <option key={v} value={v}>
                  {VCLASS_LABEL[v]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Zustand">
            <select class="input" value={f.cond} onChange={(e) => update({ cond: e.currentTarget.value as Condition | '' })}>
              <option value="">Alle Zustände</option>
              {CONDITIONS.map((c) => (
                <option key={c} value={c}>
                  {c} – {CONDITION_LABEL[c]}
                </option>
              ))}
            </select>
          </Field>
          <div class="row">
            <button class="btn grow" onClick={() => update(DEFAULT_FILTERS)}>
              Zurücksetzen
            </button>
            <button class="btn primary grow" onClick={() => setSheet(false)}>
              Fertig
            </button>
          </div>
        </div>
      </Sheet>
    </>
  )
}

function Tile(props: { g: Group; status: Filters['status'] }) {
  const { g } = props
  const cur = currency.value
  const name = g.card?.name ?? g.cardId
  const href = paths.card(g.lang, g.cardId)
  const td = direction(g.trend, 0.01)
  // "Alle": Wert im Besitz plus Erlös verkaufter Exemplare – sonst zeigten nur noch verkaufte
  // Karten "kein Preis"
  const amount =
    props.status === 'sold' ? g.sale : props.status === 'all' && g.sale !== null ? (g.value ?? 0) + g.sale : g.value
  const sold = props.status === 'sold'
  const rarity = rarityInfo(g.card?.rarity)
  return (
    <a class="tile" data-tier={rarity?.tier} href={href} onClick={(e) => (e.preventDefault(), go(href))}>
      <CardImage image={g.card?.image} name={name} number={g.card?.local_id} foil={g.items.some((e) => isFoil(e.item.variant))}>
        {g.lang !== 'de' ? <span class="badge-tl">{LANG_SHORT[g.lang]}</span> : null}
        {g.items.length > 1 ? <span class="badge-tr red">×{g.items.length}</span> : null}
        {td !== 'flat' && !sold ? (
          <span class={`badge-bl ${td}`}>
            {formatPctChange(g.trend, 0)}
          </span>
        ) : null}
      </CardImage>
      <div class="tile-name">{name}</div>
      <div class="tile-meta">
        <span class="tile-value num">{amount !== null ? formatMoney(amount, cur) : <span class="muted">kein Preis</span>}</span>
        {rarity ? (
          <span class={`rarity tier-${rarity.tier}`} title={g.card?.rarity ?? undefined}>
            <span class="sym">{rarity.symbol}</span>
          </span>
        ) : null}
      </div>
    </a>
  )
}
