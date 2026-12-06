import { useEffect, useMemo } from 'preact/hooks'
import { IconChevron } from '../components/icons'
import { Header, Spinner } from '../components/ui'
import { formatMoney, formatPct } from '../lib/format'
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
        {groups.length === 0 ? (
          <div class="empty">
            <h2>Noch keine Sets</h2>
            <p>Sobald du Karten erfasst, siehst du hier deinen Fortschritt pro Set.</p>
          </div>
        ) : (
          <>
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
    <a class="list-item" href={href} onClick={(e) => (e.preventDefault(), go(href))} style={{ alignItems: 'flex-start' }}>
      {g.logo ? (
        <img class="set-logo" src={`${g.logo}.webp`} alt="" loading="lazy" />
      ) : (
        <div class="set-logo" />
      )}
      <div class="grow">
        <div class="title ellipsis">
          {g.set?.name ?? g.setId}{' '}
          {g.langs.map((l) => (
            <span key={l} class="pill" style={{ marginLeft: '2px' }}>
              {LANG_SHORT[l]}
            </span>
          ))}
        </div>
        <div class="row between small" style={{ margin: '4px 0' }}>
          <span class="num">
            <b>
              {g.ownedMain}/{g.mainCount ?? '?'}
            </b>{' '}
            · {formatPct(pct, 0)}
            {g.ownedExtra ? ` · +${g.ownedExtra} Secret` : ''}
          </span>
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
      <IconChevron width={18} height={18} style={{ color: 'var(--faint)', flex: 'none', alignSelf: 'center' }} />
    </a>
  )
}
