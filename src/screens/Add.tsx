import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { AddForm } from '../components/AddForm'
import { IconChevron, IconSearch } from '../components/icons'
import { CardImage, Chips, Header, Illustration, Rarity, Segmented, Sheet, Spinner } from '../components/ui'
import { normalizeLocalId, sameLocalId } from '../lib/cardnumber'
import { getSetIndex, resolveById, searchCards, type ResolvedCard, type SearchHit, type SetInfo } from '../lib/catalog'
import { tcgdex, type TcgCardBrief } from '../lib/tcgdex'
import type { Condition, Currency, Lang } from '../lib/types'
import { LANG_SHORT, LANGS } from '../lib/types'
import { go, paths } from '../state/router'
import { currency, data } from '../state/store'
import { loadPref, savePref } from '../state/ui'

interface AddPrefs {
  lang: Lang
  setId: string
  setName: string
  variant: string
  condition: Condition
  currency: Currency | ''
  recentSets: Record<string, { id: string; name: string }[]>
}

const DEFAULT_PREFS: AddPrefs = { lang: 'de', setId: '', setName: '', variant: '', condition: 'NM', currency: '', recentSets: {} }

function ownedCount(cardId: string, lang: Lang): number {
  return (data.value?.items ?? []).filter((i) => i.card_id === cardId && i.lang === lang && !i.sale_date).length
}

export function Add(props: { mode: 'search' | 'quick' }) {
  const [prefs, setPrefs] = useState<AddPrefs>(() => loadPref('add', DEFAULT_PREFS))
  const update = (patch: Partial<AddPrefs>) => {
    setPrefs((p) => {
      const next = { ...p, ...patch }
      savePref('add', next)
      return next
    })
  }

  return (
    <>
      <Header title="Hinzufügen" />
      <div class="page stack">
        <Segmented
          value={props.mode}
          onChange={(m) => go(paths.add(m))}
          options={[
            { value: 'search', label: 'Suche' },
            { value: 'quick', label: 'Schnellerfassung' },
          ]}
        />
        <Chips
          value={prefs.lang}
          onChange={(lang) => update({ lang, ...(lang !== prefs.lang ? { setId: '', setName: '' } : {}) })}
          options={LANGS.map((l) => ({ value: l, label: LANG_SHORT[l] }))}
          label="Sprache"
          scroll
        />
        {props.mode === 'search' ? <SearchAdd lang={prefs.lang} prefs={prefs} update={update} /> : <QuickAdd prefs={prefs} update={update} />}
      </div>
    </>
  )
}

// ---------- Suche ----------

function SearchAdd(props: { lang: Lang; prefs: AddPrefs; update: (p: Partial<AddPrefs>) => void }) {
  const { lang } = props
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<SearchHit[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [rarity, setRarity] = useState<Record<string, string>>({})
  const [open, setOpen] = useState<SearchHit | null>(null)
  const seq = useRef(0)

  const run = async (query: string) => {
    const my = ++seq.current
    if (query.trim().length < 1) {
      setHits(null)
      setLoading(false) // eine laufende Suche darf das wegen seq nicht mehr selbst zurücksetzen
      return
    }
    setLoading(true)
    setError(null)
    try {
      const res = await searchCards(lang, query)
      if (my === seq.current) setHits(res)
    } catch {
      if (my === seq.current) setError('Suche fehlgeschlagen. Bist du online?')
    } finally {
      if (my === seq.current) setLoading(false)
    }
  }

  useEffect(() => {
    const t = setTimeout(() => void run(q), q.trim().length >= 2 ? 450 : 0)
    return () => clearTimeout(t)
  }, [q, lang])

  // Seltenheit für die ersten Treffer nachladen
  useEffect(() => {
    if (!hits?.length) return
    let cancelled = false
    const todo = hits.slice(0, 30).filter((h) => !rarity[h.id])
    ;(async () => {
      for (let i = 0; i < todo.length && !cancelled; i += 4) {
        const batch = await Promise.all(todo.slice(i, i + 4).map((h) => tcgdex.card(lang, h.id).catch(() => null)))
        if (cancelled) return
        setRarity((r) => {
          const next = { ...r }
          batch.forEach((c) => c?.rarity && (next[c.id] = c.rarity))
          return next
        })
      }
    })()
    return () => {
      cancelled = true
    }
  }, [hits])

  return (
    <>
      <form
        class="search"
        onSubmit={(e) => {
          e.preventDefault()
          void run(q)
          ;(document.activeElement as HTMLElement | null)?.blur()
        }}
      >
        <IconSearch />
        <input
          class="input"
          type="search"
          enterKeyHint="search"
          placeholder='Name oder Nummer, z. B. "Glurak" oder "4/102"'
          value={q}
          onInput={(e) => setQ(e.currentTarget.value)}
          autoFocus
        />
      </form>
      {loading ? <Spinner /> : null}
      {error ? <div class="form-error">{error}</div> : null}
      {hits && !loading && hits.length === 0 ? (
        <div class="empty">
          <Illustration />
          <h2>Keine Karte gefunden</h2>
          <p>Stimmt die Sprache? Deutsche Namen findest du unter DE, englische unter EN.</p>
        </div>
      ) : null}
      {hits && hits.length > 0 ? (
        <>
          <div class="small muted">
            {hits.length} {hits.length === 1 ? 'Treffer' : 'Treffer'} · neuste Sets zuerst
          </div>
          <div class="grid">
            {hits.map((h) => (
              <button key={h.id} class="tile" onClick={() => setOpen(h)}>
                <CardImage image={h.image} name={h.name} number={h.localId}>
                  {ownedCount(h.id, lang) ? <span class="badge-tr red">×{ownedCount(h.id, lang)}</span> : null}
                </CardImage>
                <div class="tile-name">{h.name}</div>
                <div class="tile-sub">
                  {h.setName} · {h.localId}
                  {h.official ? `/${h.official}` : ''}
                </div>
                {rarity[h.id] ? (
                  <div class="tile-sub">
                    <Rarity rarity={rarity[h.id]} />
                  </div>
                ) : null}
              </button>
            ))}
          </div>
        </>
      ) : null}
      {!hits && !loading ? (
        <div class="box small muted">
          Tipp: Für viele Karten aus demselben Set ist die <a href={paths.add('quick')}>Schnellerfassung</a> schneller.
        </div>
      ) : null}

      <AddSheet
        hit={open}
        onClose={() => setOpen(null)}
        prefs={props.prefs}
        onAdded={(variant, condition) => props.update({ variant, condition })}
      />
    </>
  )
}

/** Sheet: Karte laden und bestätigen. */
export function AddSheet(props: {
  hit: { id: string; name: string; lang: Lang } | null
  onClose: () => void
  prefs?: Pick<AddPrefs, 'variant' | 'condition' | 'currency'>
  onAdded?: (variant: string, condition: Condition) => void
}) {
  const [rc, setRc] = useState<ResolvedCard | null>(null)
  const [error, setError] = useState<string | null>(null)
  const hit = props.hit

  useEffect(() => {
    setRc(null)
    setError(null)
    if (!hit) return
    let cancelled = false
    resolveById(hit.lang, hit.id)
      .then((r) => !cancelled && (r ? setRc(r) : setError('Karte nicht gefunden.')))
      .catch(() => !cancelled && setError('Karte konnte nicht geladen werden. Bist du online?'))
    return () => {
      cancelled = true
    }
  }, [hit?.id, hit?.lang])

  return (
    <Sheet open={!!hit} title={hit?.name ?? ''} onClose={props.onClose}>
      {error ? <div class="form-error">{error}</div> : null}
      {!rc && !error ? <Spinner /> : null}
      {rc ? (
        <div class="stack">
          <CardHead rc={rc} />
          <AddForm
            rc={rc}
            defaults={{ variant: props.prefs?.variant, condition: props.prefs?.condition, currency: props.prefs?.currency || undefined }}
            onAdded={(_items, input) => {
              props.onAdded?.(input.variant, input.condition)
              props.onClose()
            }}
          />
        </div>
      ) : null}
    </Sheet>
  )
}

function CardHead(props: { rc: ResolvedCard; big?: boolean }) {
  const { rc } = props
  const owned = ownedCount(rc.cardId, rc.lang)
  return (
    <div class="row" style={{ alignItems: 'flex-start' }}>
      <div style={{ width: props.big ? '128px' : '96px', flex: 'none' }}>
        <CardImage image={rc.image} name={rc.name} number={rc.localId} eager />
      </div>
      <div class="grow">
        <div style={{ fontSize: '20px', fontWeight: 800 }}>{rc.name}</div>
        <div class="muted">
          {rc.setName} · {rc.localId}
          {rc.setOfficial ? `/${rc.setOfficial}` : ''}
        </div>
        {rc.rarity ? (
          <div class="small">
            <Rarity rarity={rc.rarity} />
          </div>
        ) : null}
        <div class="small" style={{ marginTop: '6px' }}>
          <span class="pill">{LANG_SHORT[rc.lang]}</span>{' '}
          {owned ? <span class="pill red">Du hast {owned}×</span> : <span class="pill">Neu</span>}
        </div>
        {rc.imageLang && rc.imageLang !== rc.lang ? <div class="small muted" style={{ marginTop: '6px' }}>Bild: {LANG_SHORT[rc.imageLang as Lang]}-Version</div> : null}
      </div>
    </div>
  )
}

// ---------- Schnellerfassung ----------

function QuickAdd(props: { prefs: AddPrefs; update: (p: Partial<AddPrefs>) => void }) {
  const { prefs, update } = props
  const lang = prefs.lang
  const cur = currency.value
  const [pickSet, setPickSet] = useState(false)
  const [setCards, setSetCards] = useState<TcgCardBrief[] | null>(null)
  const [setMeta, setSetMeta] = useState<{ official: number; total: number } | null>(null)
  const [setError, setSetError] = useState<string | null>(null)
  const [num, setNum] = useState('')
  const [alpha, setAlpha] = useState(false)
  const [rc, setRc] = useState<ResolvedCard | null>(null)
  const [loading, setLoading] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [recent, setRecent] = useState<{ name: string; num: string; variant: string; condition: string }[]>([])
  const inputRef = useRef<HTMLInputElement>(null)
  const seq = useRef(0)

  // Set laden
  useEffect(() => {
    setSetCards(null)
    setSetMeta(null)
    setSetError(null)
    setRc(null)
    if (!prefs.setId) return
    let cancelled = false
    tcgdex
      .set(lang, prefs.setId)
      .then((s) => {
        if (cancelled) return
        if (!s) {
          setSetError('Set in dieser Sprache nicht gefunden.')
          return
        }
        setSetCards(s.cards)
        setSetMeta({ official: s.cardCount?.official ?? 0, total: s.cardCount?.total ?? 0 })
        setTimeout(() => inputRef.current?.focus(), 50)
      })
      .catch(() => !cancelled && setSetError('Set konnte nicht geladen werden. Bist du online?'))
    return () => {
      cancelled = true
    }
  }, [prefs.setId, lang])

  const match = useMemo(() => {
    const n = num.trim().split('/')[0]
    if (!n || !setCards) return null
    return setCards.find((c) => sameLocalId(c.localId, n)) ?? null
  }, [num, setCards])

  // Karte auflösen (Varianten, Preise)
  useEffect(() => {
    const my = ++seq.current
    setRc(null)
    setMsg(null)
    const n = num.trim().split('/')[0]
    if (!n || !setCards) return
    if (!match) {
      setMsg(`Nummer ${n} gibt es in diesem Set nicht${setMeta ? ` (1–${setMeta.total})` : ''}.`)
      return
    }
    setLoading(true)
    const t = setTimeout(() => {
      resolveById(lang, match.id)
        .then((r) => my === seq.current && setRc(r))
        .catch(() => my === seq.current && setMsg('Karte konnte nicht geladen werden.'))
        .finally(() => my === seq.current && setLoading(false))
    }, 150)
    return () => clearTimeout(t)
  }, [match?.id, lang, num])

  const chooseSet = (s: { id: string; name: string }) => {
    const list = [s, ...(prefs.recentSets[lang] ?? []).filter((x) => x.id !== s.id)].slice(0, 6)
    update({ setId: s.id, setName: s.name, recentSets: { ...prefs.recentSets, [lang]: list } })
    setPickSet(false)
    setNum('')
  }

  return (
    <>
      <button class="list-item" style={{ border: '1px solid var(--border)', borderRadius: '14px' }} onClick={() => setPickSet(true)}>
        <div class="grow">
          <div class="sub">Set ({LANG_SHORT[lang]})</div>
          <div class="title">{prefs.setId ? prefs.setName : 'Set wählen'}</div>
        </div>
        {setMeta ? <span class="small muted">{setMeta.official} Karten</span> : null}
        <IconChevron width={20} height={20} />
      </button>
      {setError ? <div class="form-error">{setError}</div> : null}

      {prefs.setId && setCards ? (
        <>
          <form
            onSubmit={(e) => {
              e.preventDefault()
            }}
          >
            <div class="row">
              <input
                ref={inputRef}
                class="input quick-number"
                inputMode={alpha ? 'text' : 'numeric'}
                autoCapitalize="characters"
                autoComplete="off"
                enterKeyHint="done"
                placeholder="Nummer"
                value={num}
                onInput={(e) => setNum(e.currentTarget.value)}
                aria-label="Kartennummer"
              />
              <button type="button" class="btn small" style={{ minHeight: '64px' }} onClick={() => (setAlpha(!alpha), inputRef.current?.focus())}>
                {alpha ? '123' : 'ABC'}
              </button>
            </div>
          </form>
          {msg ? <div class="small muted">{msg}</div> : null}
          {match && !rc && loading ? (
            <div class="row">
              <div style={{ width: '96px' }}>
                <CardImage image={match.image} name={match.name} number={match.localId} eager />
              </div>
              <div class="grow">
                <div style={{ fontSize: '20px', fontWeight: 800 }}>{match.name}</div>
                <Spinner />
              </div>
            </div>
          ) : null}
          {rc ? (
            <div class="stack">
              <CardHead rc={rc} />
              <AddForm
                rc={rc}
                compact
                defaults={{ variant: prefs.variant, condition: prefs.condition, currency: prefs.currency || cur }}
                onAdded={(_items, input) => {
                  update({ variant: input.variant, condition: input.condition, currency: input.purchaseCurrency })
                  setRecent((r) => [{ name: rc.name, num: normalizeLocalId(rc.localId), variant: input.variant, condition: input.condition }, ...r].slice(0, 8))
                  setNum('')
                  setRc(null)
                  setTimeout(() => inputRef.current?.focus(), 30)
                }}
              />
            </div>
          ) : null}
          {recent.length ? (
            <div class="section">
              <h2 class="section-title">
                Gerade erfasst <small>{recent.length}</small>
              </h2>
              <div class="small muted">{recent.map((r) => `#${r.num} ${r.name} (${r.condition})`).join(' · ')}</div>
            </div>
          ) : null}
        </>
      ) : prefs.setId && !setError ? (
        <Spinner />
      ) : null}

      <SetPicker open={pickSet} lang={lang} recent={prefs.recentSets[lang] ?? []} onClose={() => setPickSet(false)} onPick={chooseSet} />
    </>
  )
}

function SetPicker(props: { open: boolean; lang: Lang; recent: { id: string; name: string }[]; onClose: () => void; onPick: (s: { id: string; name: string }) => void }) {
  const [sets, setSets] = useState<SetInfo[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [q, setQ] = useState('')

  useEffect(() => {
    if (!props.open) return
    setSets(null)
    setError(null)
    getSetIndex(props.lang)
      .then((s) => setSets([...s].reverse()))
      .catch(() => setError('Sets konnten nicht geladen werden. Bist du online?'))
  }, [props.open, props.lang])

  const filtered = useMemo(() => {
    const n = q.trim().toLowerCase()
    if (!sets) return []
    return n ? sets.filter((s) => s.name.toLowerCase().includes(n) || s.id.toLowerCase().includes(n)) : sets
  }, [sets, q])

  return (
    <Sheet open={props.open} title={`Set wählen (${LANG_SHORT[props.lang]})`} onClose={props.onClose}>
      <div class="stack">
        <div class="search">
          <IconSearch />
          <input class="input" type="search" placeholder="Set suchen, z. B. Grundset" value={q} onInput={(e) => setQ(e.currentTarget.value)} />
        </div>
        {props.recent.length && !q ? (
          <>
            <div class="small muted" style={{ fontWeight: 600 }}>
              Zuletzt verwendet
            </div>
            <div class="chips">
              {props.recent.map((s) => (
                <button key={s.id} class="chip" onClick={() => props.onPick(s)}>
                  {s.name}
                </button>
              ))}
            </div>
          </>
        ) : null}
        {error ? <div class="form-error">{error}</div> : null}
        {!sets && !error ? <Spinner /> : null}
        {sets ? (
          <div class="list">
            {filtered.slice(0, 300).map((s) => (
              <button key={s.id} class="list-item" onClick={() => props.onPick({ id: s.id, name: s.name })}>
                {s.logo ? <img class="set-logo" src={`${s.logo}.webp`} alt="" loading="lazy" crossOrigin="anonymous" /> : <div class="set-logo" />}
                <div class="grow">
                  <div class="title">{s.name}</div>
                  <div class="sub">
                    {s.id} · {s.official} Karten{s.total > s.official ? ` (+${s.total - s.official})` : ''}
                  </div>
                </div>
              </button>
            ))}
          </div>
        ) : null}
      </div>
    </Sheet>
  )
}
