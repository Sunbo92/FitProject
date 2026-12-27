import { describe, expect, it } from 'vitest'
import { addMonths, buildIcs, monthGrid, sessionAfter, shiftDates } from './schedule'

// 2001-01-01 est un lundi.
const DATES = ['2001-01-01', '2001-01-04', '2001-01-08', '2001-01-11']

describe('décalage des séances', () => {
  it('reporte une séance manquée et décale la suite sans doublon', () => {
    expect(shiftDates(DATES, [0, 3], '2001-01-02')).toEqual(['2001-01-04', '2001-01-08', '2001-01-11', '2001-01-15'])
  })

  it('ne bouge que les séances qui se chevauchent', () => {
    expect(shiftDates(['2001-01-01', '2001-01-11'], [0, 3], '2001-01-02')).toEqual(['2001-01-04', '2001-01-11'])
  })

  it('après une longue absence, repart des jours choisis', () => {
    expect(shiftDates(DATES, [0, 3], '2001-02-01')).toEqual(['2001-02-01', '2001-02-05', '2001-02-08', '2001-02-12'])
  })
})

describe('séance suivante', () => {
  const pending = [{ id: 1, date: '2001-01-01' }, { id: 2, date: '2001-01-04' }, { id: 3, date: '2001-01-08' }]

  it('annonce la date réelle quand une séance est rattrapée le jour d’une autre', () => {
    expect(sessionAfter(pending, { date: '2001-01-04', plannedSessionId: 1 }, [0, 3])).toEqual({ id: 2, date: '2001-01-08' })
  })

  it('sinon annonce la prochaine à faire telle quelle, manquée comprise', () => {
    expect(sessionAfter(pending, { date: '2001-01-01', plannedSessionId: 1 }, [0, 3])).toEqual(pending[1])
    expect(sessionAfter(pending, { date: '2001-01-04', plannedSessionId: 2 }, [0, 3])).toEqual(pending[0])
    expect(sessionAfter([pending[0]], { date: '2001-01-01', plannedSessionId: 1 }, [0, 3])).toBeUndefined()
  })
})

describe('calendrier du mois', () => {
  it('aligne les jours du lundi au dimanche', () => {
    const grid = monthGrid('2001-02')
    expect(grid).toHaveLength(35)
    expect(grid.slice(0, 4)).toEqual([null, null, null, '2001-02-01'])
    expect(grid.filter(Boolean)).toHaveLength(28)
  })

  it('change d’année', () => {
    expect(addMonths('2001-12', 1)).toBe('2002-01')
    expect(addMonths('2001-01', -1)).toBe('2000-12')
  })
})

describe('export agenda', () => {
  it('crée un événement avec heure locale et alerte', () => {
    const ics = buildIcs(
      [{ uid: 's1', date: '2001-01-01', title: 'Sport, séance A', minutes: 60 }],
      '23:30',
      new Date('2001-01-01T08:00:00Z'),
    )
    expect(ics).toContain('DTSTART:20010101T233000\r\n')
    expect(ics).toContain('DTEND:20010102T003000\r\n')
    expect(ics).toContain('SUMMARY:Sport\\, séance A\r\n')
    expect(ics).toContain('TRIGGER:-PT60M\r\n')
  })
})
