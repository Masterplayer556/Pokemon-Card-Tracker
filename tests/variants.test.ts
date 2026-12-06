import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { TcgCard } from '../src/lib/tcgdex'
import { extractPrices, extractVariants, variantClass, variantKey, variantLabel } from '../src/lib/variants'

const fixture = (name: string) =>
  JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8')) as TcgCard

describe('Varianten – Glurak Base Set 4/102', () => {
  const en = fixture('card.en.base1-4')
  const de = fixture('card.de.base1-4')

  it('Grunddaten stimmen', () => {
    expect(en.name).toBe('Charizard')
    expect(de.name).toBe('Glurak')
    expect(de.set.name).toBe('Grundset')
    expect(de.localId).toBe('4')
    expect(de.set.cardCount?.official).toBe(102)
  })

  it('erkennt alle Varianten mit stabilen Schlüsseln', () => {
    const keys = extractVariants(en).map((v) => v.key)
    expect(keys).toEqual([
      'holo|unlimited',
      'holo|shadowless|1st-edition',
      'holo|shadowless',
      'holo|1999-2000-copyright',
    ])
  })

  it('deutsche (lokalisierte) Daten ergeben dieselben Schlüssel', () => {
    expect(extractVariants(de).map((v) => v.key)).toEqual(extractVariants(en).map((v) => v.key))
  })

  it('deutsche Bezeichnungen', () => {
    expect(variantLabel('holo|shadowless|1st-edition')).toBe('Holo · 1. Edition · Shadowless')
    expect(variantLabel('reverse')).toBe('Reverse Holo')
    expect(variantLabel('normal|unlimited')).toBe('Normal · Unlimited')
    expect(variantClass('holo|shadowless|1st-edition')).toBe('first')
    expect(variantClass('reverse')).toBe('reverse')
  })

  it('Preise pro Variante getrennt', () => {
    const prices = extractPrices(en)
    const unlimited = prices.find((p) => p.variant === 'holo|unlimited')!
    const first = prices.find((p) => p.variant === 'holo|shadowless|1st-edition')!
    expect(unlimited.specific).toBe(true)
    expect(unlimited.cm_trend).toBeGreaterThan(0)
    expect(unlimited.tcp_market).toBeGreaterThan(0)
    expect(first.specific).toBe(true)
    expect(first.cm_trend).toBeGreaterThan(0)
    expect(first.cm_trend).not.toBe(unlimited.cm_trend)
    // Holo-Rare: "-holo"-Felder (Foil/Reverse) dürfen nicht verwendet werden
    expect(unlimited.cm_trend).toBe(en.pricing?.cardmarket?.trend)
  })

  it('Variante ohne eigenen Preis nutzt den Kartenpreis und ist markiert', () => {
    const copyright = extractPrices(en).find((p) => p.variant === 'holo|1999-2000-copyright')
    expect(copyright?.specific).toBe(false)
  })
})

describe('Varianten – Normal + Reverse Holo (Furret swsh3-136)', () => {
  const card = fixture('card.en.swsh3-136')

  it('Reverse Holo nutzt die Foil-Preise', () => {
    const prices = extractPrices(card)
    const normal = prices.find((p) => p.variant === 'normal')!
    const reverse = prices.find((p) => p.variant === 'reverse')!
    expect(normal.cm_trend).toBe(card.pricing?.cardmarket?.trend)
    expect(reverse.cm_trend).toBe(card.pricing?.cardmarket?.['trend-holo'])
    expect(reverse.tcp_market).not.toBe(normal.tcp_market)
  })
})

describe('Varianten – ohne variants_detailed', () => {
  it('fällt auf die einfachen Variantenflags zurück', () => {
    const v = extractVariants({ variants: { normal: true, reverse: true, holo: false, firstEdition: false } })
    expect(v.map((x) => x.key)).toEqual(['normal', 'reverse'])
  })

  it('variantKey ist sprachunabhängig', () => {
    expect(variantKey({ type: 'Holo', subtype: 'schattenlos', stamp: ['1. Auflage'], size: 'Standard' })).toBe(
      'holo|shadowless|1st-edition',
    )
    expect(variantKey({ type: 'normal', size: 'jumbo' })).toBe('normal|||jumbo')
  })
})

describe('Japanische Karte (S7D-001)', () => {
  it('liefert Cardmarket-Preis, kein Bild', () => {
    const card = fixture('card.ja.S7D-001')
    expect(card.image).toBeUndefined()
    const prices = extractPrices(card)
    expect(prices.some((p) => (p.cm_trend ?? 0) > 0)).toBe(true)
  })
})
