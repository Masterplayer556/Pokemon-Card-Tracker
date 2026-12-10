import { useEffect, useMemo, useState } from 'preact/hooks'
import { CardImage, Header, Segmented, Spinner } from '../components/ui'
import { isMainSetNumber, mainNumberPrefix } from '../lib/cardnumber'
import { formatMoney, formatPct } from '../lib/format'
import { cheapestEur, fromEur } from '../lib/pricing'
import { tcgdex } from '../lib/tcgdex'
import type { Lang, Market, SetCard } from '../lib/types'
import { go, paths } from '../state/router'
import { currency, fx, loadSetDetails, setDetails, settings } from '../state/store'
import { loadPref, savePref } from '../state/ui'
import { useSetGroups } from './Sets'

type Show = 'all' | 'missing' | 'owned'

export function SetDetail(props: { market: Market; setId: string }) {
  const cur = currency.value
  const groups = useSetGroups()
  const g = groups.find((x) => x.setId === props.setId && x.market === props.market)
  const [pref, setPref] = useState(() => loadPref('setdetail', { show: 'all' as Show, secret: true }))
  const [liveCards, setLiveCards] = useState<SetCard[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [detTried, setDetTried] = useState(false)
  const det = setDetails.value

  useEffect(() => {
    void loadSetDetails().finally(() => setDetTried(true))
  }, [])

  // Fallback: Kartenliste noch nicht in der DB → direkt von TCGdex
  const lang: Lang = g?.displayLang ?? (props.market === 'intl' ? 'de' : (props.market as Lang))
  // Auch wenn die Set-Details nicht geladen werden konnten (offline ohne Cache) – dann zeigt
  // der Fallback wenigstens eine Fehlermeldung statt eines endlosen Spinners.
  useEffect(() => {
    if ((!det && !detTried) || g?.cards) return
    let cancelled = false
    setLoadError(null)
    Promise.all([tcgdex.set(lang, props.setId), lang === 'de' ? tcgdex.set('en', props.setId).catch(() => null) : Promise.resolve(null)])
      .then(([s, en]) => {
        if (cancelled) return
        if (!s) {
          setLoadError('Kartenliste für dieses Set nicht gefunden.')
          return
        }
        const enImages = new Map((en?.cards ?? []).map((c) => [c.id, c.image ?? null]))
        setLiveCards(s.cards.map((c) => ({ id: c.id, localId: String(c.localId), name: c.name, image: c.image ?? enImages.get(c.id) ?? null })))
      })
      .catch(() => {
        if (!cancelled) setLoadError(navigator.onLine ? 'Kartenliste konnte nicht geladen werden.' : 'Offline – Kartenliste nicht verfügbar.')
      })
    return () => {
      cancelled = true
    }
  }, [det, detTried, g?.cards, lang, props.setId])

  const update = (patch: Partial<typeof pref>) => {
    const next = { ...pref, ...patch }
    setPref(next)
    savePref('setdetail', next)
  }

  const cards = g?.cards ?? liveCards
  const official = g?.official ?? null
  const owned = g?.owned ?? new Map<string, number>()

  const visible = useMemo(() => {
    if (!cards) return []
    const prefix = mainNumberPrefix(cards.map((c) => c.localId))
    return cards.filter((c) => {
      if (!pref.secret && !isMainSetNumber(c.localId, official, prefix)) return false
      const has = owned.has(c.id)
      if (pref.show === 'missing') return !has
      if (pref.show === 'owned') return has
      return true
    })
  }, [cards, pref, official, owned])

  const lf = settings.value.lang_factors[lang] ?? 1
  const priceOf = (id: string) => {
    const eur = cheapestEur(det?.prices.get(`${id}|${props.market}`) ?? [], fx.value)
    return eur === null ? null : fromEur(eur * lf, cur, fx.value)
  }

  const title = g?.set?.name ?? props.setId
  const pct = g?.mainCount ? g.ownedMain / g.mainCount : 0

  return (
    <>
      <Header title={title} backTo={paths.sets()} />
      <div class="page stack">
        {g ? (
          <div class="box stack set-hero">
            <div class="row between">
              <div>
                <div class="eyebrow">Fortschritt</div>
                <span class="set-hero-count num">
                  {g.ownedMain}
                  <small>/{g.mainCount ?? '?'}</small>
                </span>
                <div class="muted num small">
                  {formatPct(pct, 0)}
                  {g.ownedExtra ? ` · +${g.ownedExtra} Secret` : ''}
                </div>
              </div>
              {g.logo ? <img class="set-hero-logo" src={`${g.logo}.webp`} alt="" /> : null}
            </div>
            <div class={`progress ${g.mainCount !== null && g.ownedMain >= g.mainCount ? 'done' : ''}`}>
              <div style={{ width: `${Math.min(100, pct * 100)}%` }} />
            </div>
            {g.cards && g.missing.length ? (
              g.missingWithoutPrice === g.missing.length ? (
                <div class="small muted">{g.missing.length} fehlen · Preise der fehlenden Karten folgen mit dem nächsten täglichen Preis-Update.</div>
              ) : (
                <>
                  <div class="row between small">
                    <span class="muted">Kosten bis komplett ({g.missing.length} fehlen)</span>
                    <b class="num">{formatMoney(fromEur(g.costEur, cur, fx.value), cur)}</b>
                  </div>
                  {g.missingWithoutPrice ? <div class="small muted">{g.missingWithoutPrice} davon ohne Preis (nicht eingerechnet).</div> : null}
                </>
              )
            ) : null}
          </div>
        ) : null}

        <Segmented
          value={pref.show}
          onChange={(show) => update({ show })}
          options={[
            { value: 'all', label: 'Alle' },
            { value: 'missing', label: 'Nur fehlende' },
            { value: 'owned', label: 'Vorhanden' },
          ]}
        />
        <label class="row small" style={{ gap: '8px' }}>
          <input type="checkbox" checked={pref.secret} onChange={(e) => update({ secret: e.currentTarget.checked })} style={{ width: '20px', height: '20px' }} />
          Secret Rares und Extras anzeigen
        </label>

        {!cards ? (
          loadError ? (
            <div class="empty">{loadError}</div>
          ) : (
            <Spinner />
          )
        ) : visible.length === 0 ? (
          <div class="empty">{pref.show === 'missing' ? 'Nichts fehlt – Set komplett! 🎉' : 'Keine Karten.'}</div>
        ) : (
          <div class="grid">
            {visible.map((c) => {
              const count = owned.get(c.id) ?? 0
              // DE und EN teilen sich ein Set: Karte in der Sprache öffnen, in der ich sie habe
              const href = paths.card(g?.ownedLang.get(c.id) ?? lang, c.id)
              const price = count ? null : priceOf(c.id)
              return (
                <a key={c.id} class={`tile ${count ? '' : 'missing'}`} href={href} onClick={(e) => (e.preventDefault(), go(href))}>
                  <CardImage image={c.image} name={c.name} number={c.localId}>
                    {count > 1 ? <span class="badge-tr red">×{count}</span> : null}
                    {count === 1 ? <span class="badge-tr red">✓</span> : null}
                  </CardImage>
                  <div class="tile-name">
                    <span class="muted num">{c.localId}</span> {c.name}
                  </div>
                  {!count ? <div class="tile-sub num">{price !== null ? formatMoney(price, cur) : 'kein Preis'}</div> : null}
                </a>
              )
            })}
          </div>
        )}
      </div>
    </>
  )
}
