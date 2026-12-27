import { describe, expect, it } from 'vitest'
import { backupDue } from './backup'

describe('rappel de sauvegarde', () => {
  it('attend une première semaine de séances, puis revient chaque mois', () => {
    expect(backupDue('2000-03-01', undefined, null)).toBe(false)
    expect(backupDue('2000-03-07', '2000-03-01', null)).toBe(false)
    expect(backupDue('2000-03-08', '2000-03-01', null)).toBe(true)
    expect(backupDue('2000-03-30', '2000-01-01', '2000-03-01')).toBe(false)
    expect(backupDue('2000-03-31', '2000-01-01', '2000-03-01')).toBe(true)
  })
})
