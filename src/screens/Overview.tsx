import { useMemo, useState } from 'preact/hooks'
import { IconGem, IconTrend, IconWallet } from '../components/icons'
import { CardImage, Cond, Gain, Header, Illustration, Money, PctBadge, Rarity, Segmented, Sparkline, Stat } from '../components/ui'
import { isFoil } from '../lib/cardinfo'
import { LineChart, type Point } from '../components/LineChart'
import { NoData } from '../components/NoData'
import { addDays, formatDate, formatDateTime, formatMoney, todayISO } from '../lib/format'
import { priceTrend } from '../lib/pricing'
import type { Currency, SnapshotRow } from '../lib/types'
import { LANG_SHORT } from '../lib/types'
import { variantLabel } from '../lib/variants'
import { go, paths } from '../state/router'
import { currency, data, evaluated, setName, type Evaluated } from '../state/store'

const snapValue = (s: SnapshotRow, cur: Currency) => (cur === 'CHF' ? s.value_chf : cur === 'EUR' ? s.value_eur : s.value_usd)

/** Marktveränderung: aktuelle Karten, heutiger Preis vs. Preis vor N Tagen (ohne Zu-/Verkäufe). */
function marketChange(list: Evaluated[], days: 7 | 30): { change: number; pct: number; covered: number } | null {
  let now = 0
  let before = 0
  let covered = 0
  for (const { r } of list) {
    if (r.sold || r.value === null || !r.raw?.row || r.raw.source === 'manual') continue
    const row = r.raw.row
    const cur = r.raw.source === 'cardmarket' ? row.cm_trend : row.tcp_market
    const old =
      r.raw.source === 'cardmarket'
        ? days === 7
          ? row.cm_trend_7d
          : row.cm_trend_30d
        : days === 7
          ? row.tcp_market_7d
          : row.tcp_market_30d
    if (!cur || !old || r.raw.basis === 'avg30') continue
    now += r.value
    before += r.value * (old / cur)
    covered++
  }
  if (!covered || !before) return null
  return { change: now - before, pct: now / before - 1, covered }
}

function ItemRowLink(props: { e: Evaluated; cur: Currency; right: preact.ComponentChildren; rank?: number }) {
  const { item, card } = props.e
  return (
    <a class="list-item" href={paths.card(item.lang, item.card_id)} onClick={(ev) => (ev.preventDefault(), go(paths.card(item.lang, item.card_id)))}>
      {props.rank ? <span class={`rank num r${props.rank}`}>{props.rank}</span> : null}
      <div class="thumb">
        <CardImage image={card?.image} name={card?.name ?? item.card_id} foil={isFoil(item.variant)} />
      </div>
      <div class="grow">
        <div class="title ellipsis">{card?.name ?? item.card_id}</div>
        <div class="sub ellipsis">
          {setName(item.set_id, item.lang)} · {LANG_SHORT[item.lang]} · {variantLabel(item.variant)}
        </div>
        <div class="sub">
          <Cond c={item.condition} /> {card?.rarity ? <Rarity rarity={card.rarity} short /> : null}
        </div>
      </div>
      <div class="end">{props.right}</div>
    </a>
  )
}

export function Overview() {
  const d = data.value
  const cur = currency.value
  const ev = evaluated.value
  const [moverMode, setMoverMode] = useState<'cost' | 'week'>('cost')
  const [range, setRange] = useState<'30' | '90' | '365' | 'all'>('all')

  const owned = useMemo(() => ev.filter((e) => !e.r.sold), [ev])
  const sum = useMemo(() => {
    let value = 0
    let invested = 0
    let unrealized = 0
    let realized = 0
    let sold = 0
    let withoutCost = 0
    let withoutPrice = 0
    for (const { r } of ev) {
      if (r.sold) {
        sold++
        if (r.gain !== null) realized += r.gain
        continue
      }
      if (r.value !== null) value += r.value
      else withoutPrice++
      if (r.cost !== null) {
        invested += r.cost
        if (r.gain !== null) unrealized += r.gain
      } else withoutCost++
    }
    return { value, invested, unrealized, realized, sold, withoutCost, withoutPrice }
  }, [ev])

  const today = todayISO()
  const points: Point[] = useMemo(() => {
    const snaps = (d?.snapshots ?? []).filter((s) => s.day < today).map((s) => ({ x: s.day, y: snapValue(s, cur) }))
    if (owned.length) snaps.push({ x: today, y: sum.value })
    if (range === 'all') return snaps
    const from = addDays(today, -Number(range))
    return snaps.filter((p) => p.x >= from)
  }, [d?.snapshots, cur, sum.value, range, owned.length, today])

  // Mini-Verlauf im Gesamtwert-Kasten: letzte 90 Tage, unabhängig vom gewählten Zeitraum
  const spark = useMemo(() => {
    const from = addDays(today, -90)
    const vals = (d?.snapshots ?? []).filter((s) => s.day < today && s.day >= from).map((s) => snapValue(s, cur))
    if (owned.length) vals.push(sum.value)
    return vals
  }, [d?.snapshots, cur, sum.value, owned.length, today])

  const ch7 = useMemo(() => marketChange(owned, 7), [owned])
  const ch30 = useMemo(() => marketChange(owned, 30), [owned])

  const top5 = useMemo(() => [...owned].filter((e) => e.r.value !== null).sort((a, b) => b.r.value! - a.r.value!).slice(0, 5), [owned])

  const movers = useMemo(() => {
    if (moverMode === 'cost') {
      const withGain = owned.filter((e) => e.r.gain !== null)
      const up = withGain.filter((e) => e.r.gain! > 0).sort((a, b) => b.r.gain! - a.r.gain!).slice(0, 5)
      const down = withGain.filter((e) => e.r.gain! < 0).sort((a, b) => a.r.gain! - b.r.gain!).slice(0, 5)
      return { up, down, amount: (e: Evaluated) => e.r.gain!, pct: (e: Evaluated) => e.r.gainPct }
    }
    const withTrend = owned
      .map((e) => ({ e, t: priceTrend(e.r.raw) }))
      .filter((x) => x.t && x.e.r.value !== null)
      .map((x) => ({ ...x, delta: x.e.r.value! - x.e.r.value! / (1 + x.t!.pct) }))
    const deltas = new Map(withTrend.map((x) => [x.e.item.id, x]))
    const up = withTrend.filter((x) => x.delta > 0).sort((a, b) => b.delta - a.delta).slice(0, 5).map((x) => x.e)
    const down = withTrend.filter((x) => x.delta < 0).sort((a, b) => a.delta - b.delta).slice(0, 5).map((x) => x.e)
    return { up, down, amount: (e: Evaluated) => deltas.get(e.item.id)!.delta, pct: (e: Evaluated) => deltas.get(e.item.id)!.t!.pct }
  }, [owned, moverMode])

  const job = d?.lastJob
  const sub = job?.finished_at ? `Preise vom ${formatDateTime(job.finished_at)}` : 'Preise werden täglich um ca. 18 Uhr aktualisiert'

  if (!d) {
    return (
      <>
        <Header title="Card Tracker" />
        <div class="page">
          <NoData />
        </div>
      </>
    )
  }

  if (d.items.length === 0) {
    return (
      <>
        <Header title="Card Tracker" />
        <div class="page">
          <div class="empty">
            <Illustration />
            <h2>Willkommen!</h2>
            <p>Erfasse deine erste Karte – per Suche oder mit der Schnellerfassung für viele Karten.</p>
            <div class="stack" style={{ maxWidth: '320px', margin: '20px auto 0' }}>
              <a class="btn primary block big" href={paths.add('quick')}>
                Schnellerfassung
              </a>
              <a class="btn block" href={paths.add('search')}>
                Karte suchen
              </a>
            </div>
          </div>
        </div>
      </>
    )
  }

  return (
    <>
      <Header title="Card Tracker" sub={sub} />
      <div class="page">
        <section class="section hero">
          <div class="eyebrow">
            Gesamtwert · {owned.length} {owned.length === 1 ? 'Karte' : 'Karten'}
          </div>
          <div class="hero-value num">{formatMoney(sum.value, cur)}</div>
          {spark.length >= 2 ? <Sparkline values={spark} class="hero-spark" /> : null}
          <div class="hero-changes">
            <span class="change">
              <span class="muted">7 Tage</span>
              {ch7 ? <Gain value={ch7.change} cur={cur} pct={ch7.pct} /> : <span class="muted">noch kein Verlauf</span>}
            </span>
            <span class="change">
              <span class="muted">30 Tage</span>
              {ch30 ? <Gain value={ch30.change} cur={cur} pct={ch30.pct} /> : <span class="muted">noch kein Verlauf</span>}
            </span>
          </div>
          {sum.withoutPrice > 0 ? (
            <div class="small muted" style={{ marginTop: '10px' }}>
              {sum.withoutPrice} {sum.withoutPrice === 1 ? 'Karte' : 'Karten'} ohne Preis – im Kartendetail manuell erfassen.
            </div>
          ) : null}
        </section>

        <section class="section">
          <h2 class="section-title">
            Wertverlauf
            {(d?.snapshots.length ?? 0) > 30 ? (
              <span style={{ width: '210px' }}>
                <Segmented
                  value={range}
                  onChange={setRange}
                  options={[
                    { value: '30', label: '1M' },
                    { value: '90', label: '3M' },
                    { value: '365', label: '1J' },
                    { value: 'all', label: 'Alle' },
                  ]}
                />
              </span>
            ) : null}
          </h2>
          {points.length >= 2 ? (
            <LineChart points={points} format={(n) => formatMoney(n, cur)} label="Wertverlauf der Sammlung" zero />
          ) : (
            <div class="box small muted">
              Der Verlauf startet mit dem ersten täglichen Preis-Update. Ab morgen siehst du hier die Kurve.
            </div>
          )}
        </section>

        <section class="section">
          <h2 class="section-title">Investiert, Wert, Gewinn</h2>
          <div class="stat-grid">
            <Stat label="Investiert" tone="blue" icon={<IconWallet />} value={<Money value={sum.invested} cur={cur} />} />
            <Stat label="Wert" tone="gold" icon={<IconGem />} value={<Money value={sum.value} cur={cur} />} />
            <Stat
              label="Gewinn"
              tone={sum.invested && sum.unrealized < 0 ? 'loss' : 'green'}
              icon={<IconTrend />}
              value={<Gain value={sum.invested ? sum.unrealized : null} cur={cur} />}
            />
          </div>
          <div class="small muted" style={{ marginTop: '8px' }}>
            Gewinn = Wert heute − Kaufpreis (nicht realisiert).
            {sum.withoutCost > 0 ? ` ${sum.withoutCost} ${sum.withoutCost === 1 ? 'Karte' : 'Karten'} ohne Kaufpreis nicht eingerechnet.` : ''}
          </div>
          {sum.sold > 0 ? (
            <div class="box row between realized" style={{ marginTop: '10px' }}>
              <span>
                Realisiert <span class="small muted">({sum.sold} verkauft)</span>
              </span>
              <Gain value={sum.realized} cur={cur} />
            </div>
          ) : null}
        </section>

        {top5.length ? (
          <section class="section">
            <h2 class="section-title">Top 5 wertvollste</h2>
            <div class="list">
              {top5.map((e, i) => (
                <ItemRowLink key={e.item.id} e={e} cur={cur} rank={i + 1} right={<b class="num">{formatMoney(e.r.value, cur)}</b>} />
              ))}
            </div>
          </section>
        ) : null}

        <section class="section">
          <h2 class="section-title">Gewinner & Verlierer</h2>
          <Segmented
            value={moverMode}
            onChange={setMoverMode}
            options={[
              { value: 'cost', label: 'Seit Kauf' },
              { value: 'week', label: 'Preis 7 Tage' },
            ]}
          />
          {movers.up.length === 0 && movers.down.length === 0 ? (
            <div class="box small muted" style={{ marginTop: '10px' }}>
              {moverMode === 'cost'
                ? 'Trag bei deinen Karten einen Kaufpreis ein, dann siehst du hier deine grössten Gewinner und Verlierer.'
                : 'Noch keine Preisentwicklung verfügbar.'}
            </div>
          ) : (
            <div class="stack" style={{ marginTop: '10px' }}>
              {movers.up.length ? (
                <div class="list">
                  {movers.up.map((e) => (
                    <ItemRowLink
                      key={e.item.id}
                      e={e}
                      cur={cur}
                      right={
                        <div>
                          <Gain value={movers.amount(e)} cur={cur} />
                          <div>
                            <PctBadge pct={movers.pct(e)} />
                          </div>
                        </div>
                      }
                    />
                  ))}
                </div>
              ) : null}
              {movers.down.length ? (
                <div class="list">
                  {movers.down.map((e) => (
                    <ItemRowLink
                      key={e.item.id}
                      e={e}
                      cur={cur}
                      right={
                        <div>
                          <Gain value={movers.amount(e)} cur={cur} />
                          <div>
                            <PctBadge pct={movers.pct(e)} />
                          </div>
                        </div>
                      }
                    />
                  ))}
                </div>
              ) : null}
            </div>
          )}
          {moverMode === 'week' ? (
            <div class="small muted" style={{ marginTop: '6px' }}>
              Bis 7 Tage eigener Verlauf da sind: Cardmarket-Schnitt der letzten 7 vs. 30 Tage.
            </div>
          ) : null}
        </section>

        {d?.syncedAt ? (
          <p class="small muted center" style={{ marginTop: '28px' }}>
            Stand {formatDate(d.syncedAt.slice(0, 10))} · Wert = Rohpreis (NM) × Zustandsfaktor
          </p>
        ) : null}
      </div>
    </>
  )
}
