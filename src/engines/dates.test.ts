import { describe, expect, it } from 'vitest'
import { addDays, formatDate, toIsoDate, weekday } from './dates'

describe('dates', () => {
  it('garde la date locale, même tard le soir', () => {
    expect(toIsoDate(new Date(2001, 0, 5, 23, 59))).toBe('2001-01-05')
  })
  it('passe les fins de mois, d’année et les changements d’heure', () => {
    expect(addDays('2000-12-31', 1)).toBe('2001-01-01')
    expect(addDays('2000-02-28', 1)).toBe('2000-02-29')
    expect(addDays('2001-03-24', 2)).toBe('2001-03-26')
  })
  it('compte les jours depuis lundi', () => {
    expect(weekday('2001-01-01')).toBe(0)
    expect(weekday('2001-01-07')).toBe(6)
  })
  it('écrit la date en français', () => {
    expect(formatDate('2001-01-01')).toBe('lundi 1er janvier')
    expect(formatDate('2001-01-11')).toBe('jeudi 11 janvier')
  })
})
