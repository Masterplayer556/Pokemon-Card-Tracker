import { describe, expect, it } from 'vitest'
import { conditionLevel, isFoil, rarityInfo, typeColor } from '../src/lib/cardinfo'

describe('Seltenheit', () => {
  it('erkennt DE- und EN-Bezeichnungen', () => {
    expect(rarityInfo('Häufig')?.tier).toBe(1)
    expect(rarityInfo('Common')?.tier).toBe(1)
    expect(rarityInfo('Ungewöhnlich')?.tier).toBe(2)
    expect(rarityInfo('Uncommon')?.tier).toBe(2)
    expect(rarityInfo('Selten')?.tier).toBe(3)
    expect(rarityInfo('Rare Holo')?.tier).toBe(3)
    expect(rarityInfo('Doppelselten')?.tier).toBe(4)
    expect(rarityInfo('Holografisch Selten V')?.tier).toBe(4)
    expect(rarityInfo('Selten, besondere Illustration')?.tier).toBe(5)
    expect(rarityInfo('Special illustration rare')?.symbol).toBe('★★★')
    expect(rarityInfo('Promo')?.symbol).toBe('P')
    expect(rarityInfo(null)).toBeNull()
  })
})

describe('Typen, Zustand, Holo', () => {
  it('Typfarben für DE und EN', () => {
    expect(typeColor('Feuer')).toBe(typeColor('Fire'))
    expect(typeColor('Unlicht')).toBe(typeColor('Darkness'))
    expect(typeColor('Unbekannt')).toBeNull()
  })
  it('Zustand als Stufe', () => {
    expect(conditionLevel('NM')).toBe(4)
    expect(conditionLevel('EX')).toBe(3)
    expect(conditionLevel('PO')).toBe(1)
  })
  it('Holo-Glanz nur für Holo und Reverse', () => {
    expect(isFoil('holo|unlimited')).toBe(true)
    expect(isFoil('reverse')).toBe(true)
    expect(isFoil('normal||1st-edition')).toBe(false)
  })
})
