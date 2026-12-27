import { describe, expect, it } from 'vitest'
import { estimatePrompt, failureOf, looksLikeKey, readEstimate } from './mealPhoto'

const reply = { repas_visible: true, plat: 'Poulet, riz et brocoli', calories_kcal: 612, proteines_g: 43, vraie_part_de_legumes: true }

describe('photo d’un repas', () => {
  it('lit la réponse en chiffres ronds', () => {
    expect(readEstimate(reply)).toEqual({ source: 'photo', label: 'Poulet, riz et brocoli', calories: 600, protein: 45, vegetables: true })
    expect(readEstimate({ ...reply, plat: ' ' })!.label).toBe('Repas en photo')
  })

  it.each([null, 'texte', {}, { ...reply, repas_visible: false }, { ...reply, calories_kcal: -5 }, { ...reply, calories_kcal: 90_000 }, { ...reply, proteines_g: '43' }])(
    'refuse une réponse inexploitable (%o)', (value) => {
      expect(readEstimate(value)).toBeNull()
    })

  it('joint la précision seulement si elle existe', () => {
    expect(estimatePrompt('Déjeuner', ' au four ')).toContain('« au four »')
    expect(estimatePrompt('Déjeuner', '  ')).not.toContain('Précision')
  })

  it.each([
    [undefined, 'Connection error.', 'reseau'],
    [401, 'invalid x-api-key', 'cle'],
    [401, 'CORS requests are not allowed for this Organization because of its settings', 'navigateur'],
    [400, 'Your credit balance is too low to access the Anthropic API.', 'credit'],
    [400, 'You have reached your specified API usage limits.', 'credit'],
    [400, 'This API key is not scoped to a workspace, so this request must include the anthropic-workspace-id header', 'portee'],
    [402, '', 'credit'],
    [403, '', 'droits'],
    [429, 'rate limit', 'attente'],
    [529, 'overloaded', 'surcharge'],
    [400, 'autre chose', 'autre'],
  ])('explique une erreur %s (%s)', (status, message, expected) => {
    expect(failureOf(status, message)).toBe(expected)
  })

  it('distingue la limite de dépense d’un simple excès de demandes', () => {
    expect(failureOf(429, '', true)).toBe('credit')
  })

  it('reconnaît une clé utilisable', () => {
    expect(looksLikeKey(`sk-ant-api03-${'x'.repeat(30)}`)).toBe(true)
    expect(looksLikeKey(`sk-ant-admin01-${'x'.repeat(30)}`)).toBe(false)
    expect(looksLikeKey('bonjour')).toBe(false)
  })
})
