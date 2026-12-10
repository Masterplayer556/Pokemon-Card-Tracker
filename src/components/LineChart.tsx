// Liniendiagramm für Wert- und Preisverlauf (eine Serie, SVG, ohne Bibliothek).
// 2px-Linie, Fläche mit 10 % Deckkraft, Fadenkreuz beim Berühren, Tabelle als Alternative.

import { useEffect, useId, useMemo, useRef, useState } from 'preact/hooks'
import { formatCompact, formatDate, formatDateShort } from '../lib/format'

export interface Point {
  x: string // YYYY-MM-DD
  y: number
}


function niceStep(range: number, count: number): number {
  const raw = range / Math.max(1, count)
  const mag = 10 ** Math.floor(Math.log10(raw))
  const norm = raw / mag
  const step = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10
  return step * mag
}

function ticks(min: number, max: number, count = 4): number[] {
  if (min === max) {
    const pad = Math.abs(min) * 0.1 || 1
    min -= pad
    max += pad
  }
  const step = niceStep(max - min, count)
  const start = Math.floor(min / step) * step
  const out: number[] = []
  for (let v = start; v <= max + step * 0.5; v += step) out.push(Number(v.toFixed(10)))
  return out
}

export function LineChart(props: {
  points: Point[]
  format: (n: number) => string
  label: string
  height?: number
  /** Y-Achse bei 0 beginnen (für Gesamtwerte) */
  zero?: boolean
}) {
  const wrap = useRef<HTMLDivElement>(null)
  const gid = useId()
  const [width, setWidth] = useState(340)
  const [active, setActive] = useState<number | null>(null)
  const height = props.height ?? 180
  const pts = props.points

  useEffect(() => {
    const el = wrap.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(200, Math.round(e.contentRect.width))))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const geo = useMemo(() => {
    const padL = 46
    const padR = 10
    const padT = 10
    const padB = 24
    const w = width - padL - padR
    const h = height - padT - padB
    const ys = pts.map((p) => p.y)
    let min = Math.min(...ys)
    let max = Math.max(...ys)
    if (props.zero) min = Math.min(0, min)
    const t = ticks(min, max)
    min = t[0]
    max = t[t.length - 1]
    const xs = pts.map((p) => Date.parse(p.x))
    const x0 = Math.min(...xs)
    const x1 = Math.max(...xs)
    const sx = (x: number) => padL + (x1 === x0 ? w / 2 : ((x - x0) / (x1 - x0)) * w)
    const sy = (y: number) => padT + h - ((y - min) / (max - min || 1)) * h
    const coords = pts.map((p, i) => [sx(xs[i]), sy(p.y)] as const)
    const line = coords.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('')
    const base = padT + h
    const area = coords.length > 1 ? `${line}L${coords[coords.length - 1][0].toFixed(1)},${base}L${coords[0][0].toFixed(1)},${base}Z` : ''
    const longRange = x1 - x0 > 300 * 86400_000
    return { padL, padR, padT, padB, w, h, t, sy, coords, line, area, base, longRange }
  }, [pts, width, height, props.zero])

  if (pts.length === 0) return null

  // Nach einem Wechsel auf weniger Punkte (z. B. Zeitraum 1M) kann ein gewählter Index
  // ausserhalb liegen – dann den letzten Punkt zeigen statt abzustürzen.
  const idx = active !== null && active < pts.length ? active : pts.length - 1
  const cur = pts[idx]
  const [cx, cy] = geo.coords[idx]

  const pick = (clientX: number) => {
    const rect = wrap.current!.getBoundingClientRect()
    const x = clientX - rect.left
    let best = 0
    let bestD = Infinity
    geo.coords.forEach(([px], i) => {
      const d = Math.abs(px - x)
      if (d < bestD) {
        bestD = d
        best = i
      }
    })
    setActive(best)
  }

  const xLabel = (iso: string) => (geo.longRange ? formatDate(iso) : formatDateShort(iso))
  const xTicks = pts.length > 2 && width > 320 ? [0, Math.floor((pts.length - 1) / 2), pts.length - 1] : pts.length > 1 ? [0, pts.length - 1] : [0]

  return (
    <div class="chart">
      <div class="chart-readout" aria-live="polite">
        <b style={{ color: 'var(--text)' }}>{props.format(cur.y)}</b> · {formatDate(cur.x)}
      </div>
      <div
        ref={wrap}
        tabIndex={0}
        role="img"
        aria-label={`${props.label}: ${pts.length} Werte von ${formatDate(pts[0].x)} bis ${formatDate(pts[pts.length - 1].x)}, zuletzt ${props.format(pts[pts.length - 1].y)}`}
        onPointerDown={(e) => pick(e.clientX)}
        onPointerMove={(e) => pick(e.clientX)}
        onPointerLeave={() => setActive(null)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') setActive(Math.max(0, idx - 1))
          if (e.key === 'ArrowRight') setActive(Math.min(pts.length - 1, idx + 1))
        }}
        style={{ outline: 'none' }}
      >
        <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
          <defs>
            <linearGradient id={`cl${gid}`} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" class="stop-a" />
              <stop offset="1" class="stop-b" />
            </linearGradient>
            <linearGradient id={`ca${gid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" class="stop-area" stop-opacity=".32" />
              <stop offset="1" class="stop-area" stop-opacity="0" />
            </linearGradient>
          </defs>
          <g class="axis">
            {geo.t.map((v) => (
              <g key={v}>
                <line class="gridline" x1={geo.padL} x2={width - geo.padR} y1={geo.sy(v)} y2={geo.sy(v)} stroke-width="1" />
                <text x={geo.padL - 6} y={geo.sy(v) + 4} text-anchor="end" class="num">
                  {formatCompact(v)}
                </text>
              </g>
            ))}
            {xTicks.map((i, k) => (
              <text
                key={i}
                x={geo.coords[i][0]}
                y={height - 6}
                text-anchor={k === 0 && xTicks.length > 1 ? 'start' : k === xTicks.length - 1 && xTicks.length > 1 ? 'end' : 'middle'}
              >
                {xLabel(pts[i].x)}
              </text>
            ))}
          </g>
          {geo.area ? <path class="area" d={geo.area} fill={`url(#ca${gid})`} /> : null}
          {pts.length > 1 ? (
            <path class="line" d={geo.line} stroke={`url(#cl${gid})`} stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" />
          ) : null}
          {active !== null ? (
            <line class="crosshair" x1={cx} x2={cx} y1={geo.padT} y2={geo.base} stroke-width="1" />
          ) : null}
          <circle class="dot-halo" cx={cx} cy={cy} r="10" />
          <circle class="dot" cx={cx} cy={cy} r="4.5" stroke-width="2.5" />
        </svg>
      </div>
      <details class="small muted" style={{ marginTop: '6px' }}>
        <summary>Werte als Tabelle</summary>
        <table class="num" style={{ width: '100%', marginTop: '6px', borderCollapse: 'collapse' }}>
          <tbody>
            {[...pts].reverse().map((p) => (
              <tr key={p.x}>
                <td style={{ padding: '3px 0' }}>{formatDate(p.x)}</td>
                <td style={{ textAlign: 'right', color: 'var(--text)' }}>{props.format(p.y)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  )
}
