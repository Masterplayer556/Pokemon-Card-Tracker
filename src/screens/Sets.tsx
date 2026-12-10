import { useEffect, useMemo } from 'preact/hooks'

import { NoData } from '../components/NoData'
import { IconCards, IconCheck, IconStack } from '../components/icons'
import { Header, Illustration, Ring, Spinner, Stat } from '../components/ui'
import { formatMoney } from '../lib/format'
import { fromEur } from '../lib/pricing'
import { LANG_SHORT } from '../lib/types'
import { go, paths } from '../state/router'
import { currency, data, fx, loadSetDetails, setDetails, setMap, settings } from '../state/store'
import { buildSetGroups, type SetGroup } from './setsModel'

export function useSetGroups(): SetGroup[] {
  const d = data.value
  const det = setDetails.value
  return useMemo(() => {
    const cardLocalIds = new Map((d?.cards ?? []).map((c) => [c.card_id, c.local_id]))
    return buildSetGroups({
      items: d?.items ?? [],
      sets: setMap.value,
      cardLocalIds,
      setCards: det?.cards ?? null,
      setPrices: det?.prices ?? null,
      fx: fx.value,
      langFactors: settings.value.lang_factors,
    })
  }, [d?.items, d?.cards, setMap.value, det, fx.value, settings.value])
}

export function Sets() {
  const cur = currency.value
  const groups = useSetGroups()
  const det = setDetails.value

  useEffect(() => {
    void loadSetDetails()
  }, [])

  return (
    <>
      <Header title="Sets" />
      <div class="page">
        {!data.value ? (
          <NoData />
        ) : groups.length === 0 ? (
          <div class="empty">
            <Illustration />
            <h2>Noch keine Sets</h2>
            <p>Sobald du Karten erfasst, siehst du hier deinen Fortschritt pro Set.</p>
          </div>
        ) : (
          <>
            <SetsSummary groups={groups} />
            {!det ? <Spinner /> : null}
            <div class="list">
              {groups.map((g) => (
                <SetLine key={g.key} g={g} cur={cur} />
              ))}
            </div>
            <p class="small muted" style={{ marginTop: '12px' }}>
              Fortschritt zählt jede Karte einmal, egal welche Variante (verkaufte zählen nicht). DE und EN zählen zusammen. Kosten bis komplett: günstigste Variante in
              Near Mint.
            </p>
          </>
        )}
      </div>
    </>
  )
}

function SetLine(props: { g: SetGroup; cur: ReturnType<typeof currency.peek> }) {
  const { g, cur } = props
  const href = paths.set(g.market, g.setId)
  const pct = g.mainCount ? g.ownedMain / g.mainCount : 0
  const done = g.mainCount !== null && g.ownedMain >= g.mainCount
  return (
    <a class="list-item" href={href} onClick={(e) => (e.preventDefault(), go(href))}>
      <Ring value={pct} done={done} label={`${g.ownedMain} von ${g.mainCount ?? '?'} Karten`} />
      <div class="grow">
        <div class="title ellipsis">
          {g.symbol ? <img class="set-symbol" src={`${g.symbol}.webp`} alt="" loading="lazy" /> : null} {g.set?.name ?? g.setId}
        </div>
        <div class="sub num" style={{ margin: '2px 0 6px' }}>
          <b style={{ color: 'var(--text)' }}>
            {g.ownedMain}/{g.mainCount ?? '?'}
          </b>
          {g.ownedExtra ? ` · +${g.ownedExtra} Secret` : ''}
          {g.set?.release_date ? ` · ${g.set.release_date.slice(0, 4)}` : ''}{' '}
          {g.langs.map((l) => (
            <span key={l} class="pill" style={{ marginLeft: '3px' }}>
              {LANG_SHORT[l]}
            </span>
          ))}
        </div>
        <div class={`progress ${done ? 'done' : ''}`}>
          <div style={{ width: `${Math.min(100, pct * 100)}%` }} />
        </div>
        {g.cards ? (
          <div class="sub" style={{ marginTop: '4px' }}>
            {done
              ? 'Komplett ✓'
              : g.missingWithoutPrice === g.missing.length
                ? `${g.missing.length} fehlen · Preise folgen mit dem nächsten Preis-Update`
                : `Bis komplett: ${formatMoney(fromEur(g.costEur, cur, fx.value), cur)}${g.missingWithoutPrice ? ` (+${g.missingWithoutPrice} ohne Preis)` : ''}`}
          </div>
        ) : null}
      </div>
      {g.logo ? (
        <span class="set-logo-wrap">
          <img class="set-logo" src={`${g.logo}.webp`} alt="" loading="lazy" />
        </span>
      ) : null}
    </a>
  )
}

function SetsSummary(props: { groups: SetGroup[] }) {
  const complete = props.groups.filter((g) => g.mainCount !== null && g.ownedMain >= g.mainCount).length
  const unique = props.groups.reduce((s, g) => s + g.owned.size, 0)
  return (
    <div class="stat-grid" style={{ marginBottom: '14px' }}>
      <Stat label="Sets" tone="violet" icon={<IconStack />} value={<span class="num">{props.groups.length}</span>} />
      <Stat label="Komplett" tone="green" icon={<IconCheck />} value={<span class="num">{complete}</span>} />
      <Stat label="Verschiedene Karten" tone="blue" icon={<IconCards />} value={<span class="num">{unique}</span>} />
    </div>
  )
}
