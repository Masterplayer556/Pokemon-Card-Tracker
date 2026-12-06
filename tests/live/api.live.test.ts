// Tests gegen die echten APIs (TCGdex, Frankfurter) mit bekannten Beispielkarten.
// Laufen in GitHub Actions (Workflow "Tests") und lokal mit: npm run test:live

import { describe, expect, it } from 'vitest'
import { getSetIndex, resolveById, resolveByRef, searchCards } from '../../src/lib/catalog'
import { fetchFx } from '../../src/lib/fx'
import { tcgdex } from '../../src/lib/tcgdex'

describe('TCGdex: Glurak Base Set 4/102', () => {
  it('Schnellerfassung: Set + Nummer (DE) → Glurak', async () => {
    const card = await resolveByRef({ lang: 'de', setId: 'base1', localId: '4' })
    expect(card).not.toBeNull()
    expect(card!.name).toBe('Glurak')
    expect(card!.setName).toBe('Grundset')
    expect(card!.localId).toBe('4')
    expect(card!.setOfficial).toBe(102)
    expect(card!.market).toBe('intl')
    // DE-Grundset hat kein eigenes Bild → EN-Bild als Ersatz
    expect(card!.image).toMatch(/^https:\/\/assets\.tcgdex\.net\//)
    expect(card!.variants.map((v) => v.key)).toContain('holo|unlimited')
    const unlimited = card!.prices.find((p) => p.variant === 'holo|unlimited')
    expect(unlimited?.cm_trend ?? 0).toBeGreaterThan(0)
  })

  it('Suche nach Nummer "4/102" findet base1-4', async () => {
    const hits = await searchCards('de', '4/102')
    expect(hits.map((h) => h.id)).toContain('base1-4')
    expect(hits.every((h) => h.localId.replace(/^0+/, '') === '4')).toBe(true)
  })

  it('Suche nach Name "Glurak" findet base1-4', async () => {
    const hits = await searchCards('de', 'Glurak')
    const hit = hits.find((h) => h.id === 'base1-4')
    expect(hit?.setName).toBe('Grundset')
  })

  it('Suche "Glurak 4/102" ist eindeutig', async () => {
    const hits = await searchCards('de', 'Glurak 4/102')
    expect(hits.map((h) => h.id)).toEqual(['base1-4'])
  })

  it('EN: Charizard über die Karten-ID', async () => {
    const card = await resolveById('en', 'base1-4')
    expect(card!.name).toBe('Charizard')
    expect(card!.rarity).toBe('Rare')
  })
})

describe('TCGdex: weitere Beispielkarten', () => {
  it('Pikachu base1-58 hat mehrere Varianten mit getrennten Preisen', async () => {
    const card = await resolveById('en', 'base1-58')
    const keys = card!.variants.map((v) => v.key)
    expect(keys).toContain('normal|unlimited')
    expect(keys).toContain('normal|shadowless|1st-edition')
  })

  it('Japanische Karte S7D-001 (Suicune V)', async () => {
    const card = await resolveByRef({ lang: 'ja', setId: 'S7D', localId: '1' })
    expect(card!.cardId).toBe('S7D-001')
    expect(card!.market).toBe('ja')
  })

  it('Set-Liste ohne TCG Pocket', async () => {
    const sets = await getSetIndex('de')
    expect(sets.find((s) => s.id === 'base1')?.official).toBe(102)
    expect(sets.find((s) => s.id === 'A1')).toBeUndefined()
  })

  it('Set base1 hat 102 Karten', async () => {
    const set = await tcgdex.set('de', 'base1')
    expect(set!.cards).toHaveLength(102)
  })
})

describe('Frankfurter: Wechselkurse', () => {
  it('liefert CHF und USD zu EUR', async () => {
    const fx = await fetchFx()
    expect(fx.chf).toBeGreaterThan(0.5)
    expect(fx.chf).toBeLessThan(2)
    expect(fx.usd).toBeGreaterThan(0.5)
  })

  it('historischer Kurs', async () => {
    const fx = await fetchFx('2024-03-15')
    expect(fx.day).toBe('2024-03-15')
    expect(fx.chf).toBeCloseTo(0.9613, 3)
  })
})
