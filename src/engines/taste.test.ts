import { describe, expect, it } from 'vitest'
import { tasteFrom, withSwap } from './taste'

const swap = (date: string, recipeId = 'a') => ({ date, recipeId })

describe('goûts', () => {
  it('écarte une recette changée deux soirs, et la reprend une fois cuisinée', () => {
    expect(tasteFrom([swap('2001-01-01')], []).aside).toEqual([])
    const twice = [swap('2001-01-01'), swap('2001-01-09'), swap('2001-01-09', 'b')]
    expect(tasteFrom(twice, []).aside).toEqual(['a'])
    expect(tasteFrom(twice, [swap('2001-01-10')])).toEqual({ aside: [], made: { a: 1 } })
    expect(tasteFrom(twice, [swap('2000-12-01')])).toEqual({ aside: ['a'], made: { a: 1 } })
  })

  it('compte une fois par soir au plus, et oublie une hésitation', () => {
    const first = withSwap([], '2001-01-01', 'a', 'b')
    expect(first).toEqual([swap('2001-01-01')])
    const back = withSwap(first, '2001-01-01', 'b', 'a')
    expect(back).toEqual([swap('2001-01-01', 'b')])
    expect(withSwap(back, '2001-01-01', 'a', 'b')).toEqual(first)
    expect(withSwap(first, '2001-01-01', 'a', 'a')).toBe(first)
    expect(withSwap(first, '2001-01-08', 'c', 'a')).toHaveLength(2)
  })
})
