import { describe, expect, it } from 'vitest'
import {
  compareLocalId,
  isMainSetNumber,
  mainNumberPrefix,
  localIdCandidates,
  normalizeLocalId,
  parseQuery,
  sameLocalId,
} from '../src/lib/cardnumber'
import { setIdFromCardId } from '../src/lib/tcgdex'

describe('Kartennummern', () => {
  it('versteht Name und Nummer', () => {
    expect(parseQuery('Glurak')).toEqual({ name: 'Glurak', number: null, total: null })
    expect(parseQuery('4/102')).toEqual({ name: null, number: '4', total: 102 })
    expect(parseQuery('Glurak 4/102')).toEqual({ name: 'Glurak', number: '4', total: 102 })
    expect(parseQuery('TG01')).toEqual({ name: null, number: 'TG01', total: null })
    expect(parseQuery('Glurak-ex 199/165')).toEqual({ name: 'Glurak-ex', number: '199', total: 165 })
    // Unter-Serien (Radiant Collection, Trainer Gallery): keine Set-Grösse
    expect(parseQuery('RC1/RC32')).toEqual({ name: null, number: 'RC1', total: null })
    expect(parseQuery('TG01/TG30')).toEqual({ name: null, number: 'TG01', total: null })
  })

  it('vergleicht Nummern ohne führende Nullen', () => {
    expect(normalizeLocalId('004')).toBe('4')
    expect(normalizeLocalId('TG01')).toBe('TG1')
    expect(sameLocalId('001', '1')).toBe(true)
    expect(sameLocalId('14', '4')).toBe(false)
  })

  it('erzeugt Suchvarianten', () => {
    expect(localIdCandidates('4')).toEqual(expect.arrayContaining(['4', '04', '004']))
    expect(localIdCandidates('TG01')).toContain('TG01')
  })

  it('sortiert und erkennt Secret Rares', () => {
    expect(['10', '2', 'TG1', '1'].sort(compareLocalId)).toEqual(['1', '2', '10', 'TG1'])
    expect(isMainSetNumber('102', 102)).toBe(true)
    expect(isMainSetNumber('103', 102)).toBe(false)
    expect(isMainSetNumber('TG01', 195)).toBe(false)
  })

  it('erkennt Hauptnummern in Promo-Sets mit Präfix (SWSH001)', () => {
    expect(mainNumberPrefix(['1', '2', 'TG01'])).toBe('')
    const promo = ['SWSH001', 'SWSH002', 'SWSH307']
    const prefix = mainNumberPrefix(promo)
    expect(prefix).toBe('SWSH')
    expect(isMainSetNumber('SWSH001', 307, prefix)).toBe(true)
    expect(isMainSetNumber('swsh307', 307, prefix)).toBe(true)
    expect(isMainSetNumber('SWSH308', 307, prefix)).toBe(false)
    expect(isMainSetNumber('SM01', 307, prefix)).toBe(false)
  })

  it('leitet die Set-ID aus der Karten-ID ab', () => {
    expect(setIdFromCardId('base1-4', '4')).toBe('base1')
    expect(setIdFromCardId('sv03.5-199', '199')).toBe('sv03.5')
    expect(setIdFromCardId('30th-c-001', '001')).toBe('30th-c')
  })
})
