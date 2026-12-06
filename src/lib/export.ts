// Export der Sammlung als CSV (Excel, Semikolon) oder JSON.

import { isoInZurich, todayISO } from './format'
import type { ItemResult } from './pricing'
import type { CardRow, Currency, ItemRow } from './types'
import { CONDITION_LABEL, LANG_SHORT } from './types'
import { variantLabel } from './variants'

export interface ExportRow {
  item: ItemRow
  card: CardRow | undefined
  setName: string
  r: ItemResult
}

const round = (n: number | null) => (n === null ? null : Math.round(n * 100) / 100)

function csvCell(v: unknown): string {
  if (v === null || v === undefined) return ''
  const s = typeof v === 'number' ? String(v) : String(v)
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function toCsv(rows: ExportRow[], cur: Currency): string {
  const head = [
    'Name',
    'Set',
    'Nummer',
    'Sprache',
    'Variante',
    'Zustand',
    'Seltenheit',
    `Wert (${cur})`,
    'Preisquelle',
    'Kaufpreis',
    'Kaufwährung',
    'Kaufdatum',
    `Kaufpreis (${cur})`,
    'Verkauft am',
    'Verkaufspreis',
    'Verkaufswährung',
    `Gewinn (${cur})`,
    'Notiz',
    'Karten-ID',
    'Erfasst',
  ]
  const lines = [head.join(';')]
  for (const { item, card, setName, r } of rows) {
    lines.push(
      [
        card?.name ?? item.card_id,
        setName,
        card?.local_id ?? '',
        LANG_SHORT[item.lang],
        variantLabel(item.variant),
        `${item.condition} (${CONDITION_LABEL[item.condition]})`,
        card?.rarity ?? '',
        round(r.value),
        r.raw?.source ?? '',
        item.purchase_price,
        item.purchase_price !== null ? item.purchase_currency : '',
        item.purchase_date ?? '',
        round(r.cost),
        item.sale_date ?? '',
        item.sale_price,
        item.sale_currency ?? '',
        round(r.gain),
        item.note ?? '',
        item.card_id,
        isoInZurich(new Date(item.created_at)), // Schweizer Datum, nicht UTC
      ]
        .map(csvCell)
        .join(';'),
    )
  }
  // BOM, damit Excel Umlaute richtig liest
  return '﻿' + lines.join('\r\n')
}

export function toJson(rows: ExportRow[], cur: Currency): string {
  return JSON.stringify(
    {
      exportiert: new Date().toISOString(),
      waehrung: cur,
      exemplare: rows.map(({ item, card, setName, r }) => ({
        ...item,
        name: card?.name ?? null,
        set_name: setName,
        local_id: card?.local_id ?? null,
        rarity: card?.rarity ?? null,
        image: card?.image ?? null,
        wert: round(r.value),
        preisquelle: r.raw?.source ?? null,
        kaufpreis_umgerechnet: round(r.cost),
        gewinn: round(r.gain),
      })),
    },
    null,
    2,
  )
}

export function download(content: string, filename: string, type: string): void {
  const blob = new Blob([content], { type })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}

export const exportFilename = (ext: string) => `card-tracker-${todayISO()}.${ext}`
