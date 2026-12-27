import { describe, expect, it } from 'vitest'
import { elapsedSeconds, formatDuration } from './clock'

describe('clock', () => {
  it('calcule le temps depuis l’heure de départ', () => {
    expect(elapsedSeconds(1000, 91_500)).toBe(90)
    expect(elapsedSeconds(5000, 1000)).toBe(0)
  })

  it('formate en minutes et secondes', () => {
    expect(formatDuration(5)).toBe('0:05')
    expect(formatDuration(754)).toBe('12:34')
  })
})
