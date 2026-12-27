import { describe, expect, it } from 'vitest'
import { readSteps } from './steps'

describe('readSteps', () => {
  it('lit les formes que le raccourci ou le clavier peuvent donner', () => {
    for (const text of ['2324', ' 2 324 ', '2\u202f324 pas', '2324 count\n', '2323,6']) expect(readSteps(text)).toBe(2324)
  })

  it('refuse tout le reste', () => {
    for (const text of ['', 'bonjour 12', '2324\n0', '-5', '250000', 'https://exemple.test/42']) expect(readSteps(text)).toBeNull()
  })
})
