import { expect, test, type Page, type Route } from '@playwright/test'

const FAKE_KEY = `sk-ant-api03-${'x'.repeat(32)}`
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })

async function start(page: Page, now: string) {
  await page.clock.setFixedTime(new Date(now))
  await page.goto('./')
  await button(page, 'Repas').click()
  await button(page, 'Remplir le questionnaire').click()
  await button(page, 'Femme').click()
  await page.getByLabel('Année de naissance').fill('1990')
  await page.getByLabel('Taille').fill('170')
  await page.getByLabel('Poids').fill('65')
  await button(page, 'Continuer').click()
  await button(page, 'Perte de graisse').click()
  for (let step = 0; step < 4; step++) await button(page, 'Continuer').click()
  await button(page, 'Créer mon programme').click()
  await button(page, 'Repas').click()
}

const json = (route: Route, status: number, body: unknown) =>
  route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) })
const apiError = (type: string, message: string) => ({ type: 'error', error: { type, message }, request_id: 'req_test' })
const answer = (value: unknown) => ({
  id: 'msg_test', type: 'message', role: 'assistant', model: 'claude-opus-5-6', stop_reason: 'end_turn', stop_sequence: null,
  content: [{ type: 'text', text: JSON.stringify(value) }], usage: { input_tokens: 1, output_tokens: 1 },
})

/** Petite image unie, au format d'une photo. */
const picture = async (page: Page) => Buffer.from(await page.evaluate(() => {
  const canvas = document.createElement('canvas')
  canvas.width = 1600
  canvas.height = 1200
  canvas.getContext('2d')!.fillRect(0, 0, 1600, 1200)
  return canvas.toDataURL('image/png').split(',')[1]
}), 'base64')

test('note une recette, une estimation et le dîner prévu, puis corrige', async ({ page }) => {
  await start(page, '2035-01-02T20:00:00')
  await button(page, 'Créer mon menu').click()

  await button(page, /^Petit-déjeuner Facultatif/).click()
  await button(page, 'Une recette de l’app').click()
  await button(page, /^Porridge à la banane/).click()
  await button(page, 'Enregistrer').click()
  await expect(button(page, /^Petit-déjeuner ✓ Porridge à la banane/)).toBeVisible()

  await button(page, /^Déjeuner À noter/).click()
  await button(page, 'Estimer à la main').click()
  await button(page, 'Grande').click()
  await page.getByRole('group', { name: 'Légumes' }).getByRole('button', { name: 'Bonne part' }).click()
  await button(page, 'Noter ce repas').click()
  await expect(button(page, /^Déjeuner ✓ Estimation à la main/)).toBeVisible()

  // « C’est fait » note aussi le dîner ; l’effacer rouvre la carte.
  await button(page, 'C’est fait').click()
  await expect(page.getByRole('heading', { name: 'Ce soir : fait ✓' })).toBeVisible()
  await button(page, /^Dîner ✓/).click()
  await button(page, 'Effacer').click()
  await expect(button(page, 'C’est fait')).toBeVisible()
  await button(page, /^Dîner À noter/).click()
  await button(page, 'Estimer à la main').click()
  await button(page, 'Noter ce repas').click()
  await expect(page.getByRole('heading', { name: 'Ce soir : autre repas noté ✓' })).toBeVisible()

  await page.reload()
  await button(page, 'Repas').click()
  await expect(page.getByText(/^Noté ce jour : environ/)).toBeVisible()
  await button(page, 'jeudi 4 janvier').click()
  await expect(page.getByRole('heading', { name: 'Ce que j’ai mangé' })).toHaveCount(0)
})

test('analyse une photo avec la clé du téléphone, absente de la sauvegarde', async ({ page }) => {
  await start(page, '2035-01-02T13:00:00')
  let creditLeft = false
  const sent: { headers: Record<string, string>; body: string }[] = []
  await page.route('https://api.anthropic.com/**', (route) => {
    const request = route.request()
    if (request.url().includes('/v1/models/')) return json(route, 200, { type: 'model', id: 'claude-opus-5-6', display_name: 'Claude', created_at: '2035-01-01T00:00:00Z' })
    sent.push({ headers: request.headers(), body: request.postData() ?? '' })
    if (!creditLeft) return json(route, 400, apiError('invalid_request_error', 'Your credit balance is too low to access the Anthropic API.'))
    return json(route, 200, answer({ repas_visible: true, plat: 'Poulet, riz et brocoli', calories_kcal: 612, proteines_g: 43, vraie_part_de_legumes: true }))
  })

  await button(page, 'Profil').click()
  await page.getByLabel('Clé Claude').fill('bonjour')
  await button(page, 'Enregistrer la clé').click()
  await expect(page.getByText(/Ce n’est pas une clé Claude/)).toBeVisible()
  await page.getByLabel('Clé Claude').fill(FAKE_KEY)
  await button(page, 'Enregistrer la clé').click()
  await expect(page.getByText(/^Clé acceptée/)).toBeVisible()

  await button(page, 'Repas').click()
  await button(page, /^Déjeuner À noter/).click()
  await page.getByLabel('Ajouter une photo').setInputFiles({ name: 'repas.png', mimeType: 'image/png', buffer: await picture(page) })
  await page.getByLabel(/Une précision/).fill('sauce au yaourt')
  expect(sent).toHaveLength(0)
  await button(page, 'Analyser avec Claude').click()
  await expect(page.getByRole('status')).toContainText('crédits du mois sont épuisés')

  creditLeft = true
  await button(page, 'Analyser avec Claude').click()
  await expect(page.getByRole('heading', { name: 'Poulet, riz et brocoli' })).toBeVisible()
  await button(page, 'Plus : Calories (kcal)').click()
  await button(page, 'Enregistrer').click()
  await expect(button(page, 'Déjeuner ✓ Poulet, riz et brocoli · 650 kcal · 45 g prot.')).toBeVisible()

  const { headers, body } = sent.at(-1)!
  expect(headers['anthropic-dangerous-direct-browser-access']).toBe('true')
  const { model, messages } = JSON.parse(body)
  expect(model).toBe('claude-opus-5-6')
  expect(messages[0].content[0].source.media_type).toBe('image/jpeg')
  expect(messages[0].content[1].text).toContain('sauce au yaourt')

  // La clé n’est dans aucune table : la sauvegarde, qui les copie toutes, ne peut pas la contenir.
  const stored = await page.evaluate(async () => {
    const open = indexedDB.open('fitcoach')
    await new Promise((resolve) => { open.onsuccess = resolve })
    const database = open.result
    const rows = await Promise.all([...database.objectStoreNames].map((name) => new Promise((resolve) => {
      const all = database.transaction(name).objectStore(name).getAll()
      all.onsuccess = () => resolve(all.result)
    })))
    database.close()
    return JSON.stringify(rows)
  })
  expect(stored).toContain('Poulet, riz et brocoli')
  expect(stored).not.toContain('sk-ant-')

  await button(page, 'Profil').click()
  await button(page, 'Retirer la clé').click()
  await button(page, /^Toucher encore/).click()
  await expect(page.getByLabel('Clé Claude')).toBeVisible()
})

test('le dimanche, la semaine à table se résume sans compter les oublis', async ({ page }) => {
  await start(page, '2035-01-05T21:00:00')
  const note = async (slot: string) => {
    await button(page, new RegExp(`^${slot} À noter`)).click()
    await button(page, 'Estimer à la main').click()
    await button(page, 'Noter ce repas').click()
    await expect(button(page, new RegExp(`^${slot} ✓`))).toBeVisible()
  }
  for (const now of ['2035-01-05T21:00:00', '2035-01-06T21:00:00']) {
    await page.clock.setFixedTime(new Date(now))
    await page.reload()
    await button(page, 'Repas').click()
    for (const slot of ['Déjeuner', 'Dîner']) await note(slot)
  }
  await page.clock.setFixedTime(new Date('2035-01-07T18:00:00'))
  await page.reload()
  const card = page.locator('section', { has: page.getByRole('heading', { name: 'Ta semaine à table' }) })
  await expect(card.getByText('Ta journée type')).toBeVisible()
  await expect(card.getByText(/Déjeuners et dîners notés : 4 sur 12\. Les 8 autres/)).toBeVisible()
  await button(page, 'Repas').click()
  await button(page, 'Mon bilan de la semaine').click()
  await expect(page.getByRole('heading', { name: 'Cette semaine' })).toBeVisible()
  await button(page, '‹ Avant').click()
  await expect(page.getByText(/Rien de noté cette semaine/)).toBeVisible()
})

test('sans clé, la photo reste avec le repas, puis s’analyse quand la clé arrive', async ({ page }) => {
  await start(page, '2035-01-02T13:00:00')
  let calls = 0
  await page.route('https://api.anthropic.com/**', (route) => {
    calls++
    return json(route, 200, answer({ repas_visible: true, plat: 'Pâtes au thon', calories_kcal: 720, proteines_g: 41, vraie_part_de_legumes: false }))
  })
  await button(page, /^Déjeuner À noter/).click()
  await page.getByLabel('Ajouter une photo').setInputFiles({ name: 'repas.png', mimeType: 'image/png', buffer: await picture(page) })
  await expect(page.getByRole('img', { name: 'Ton repas' })).toBeVisible()
  await button(page, 'Noter ce repas').click()
  await expect(button(page, /^Déjeuner ✓ Repas en photo/)).toBeVisible()
  expect(calls).toBe(0)

  // Une semaine plus tard, le jour n’est plus dans la bande : la photo reste accessible.
  await page.clock.setFixedTime(new Date('2035-01-09T13:00:00'))
  await page.evaluate((key) => localStorage.setItem('fitcoach.claudeKey', key), FAKE_KEY)
  await page.reload()
  await button(page, 'Repas').click()
  await button(page, /^Analyser ma photo en attente/).click()
  await button(page, 'Faire analyser la photo').click()
  await button(page, 'Analyser avec Claude').click()
  await button(page, 'Enregistrer').click()
  await expect(button(page, /^Déjeuner ✓ Pâtes au thon/)).toBeVisible()
  await expect(button(page, /photo en attente/)).toHaveCount(0)
  expect(calls).toBe(1)
})
