import { expect, test, type Page } from '@playwright/test'

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name })

/** Un autre jour, l'app étant restée ouverte en arrière-plan : pas de rechargement. */
async function comeBack(page: Page, time: string) {
  await page.clock.setFixedTime(new Date(time))
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
}

/** Suit toutes les consignes de la séance ouverte, jusqu'au résumé. */
async function train(page: Page) {
  await button(page, 'Commencer la séance').click()
  await button(page, /^En forme/).click()
  await button(page, 'Échauffement fait').click()
  const ready = button(page, 'Je suis en place')
  const validate = button(page, /^Valider la série/)
  const answer = button(page, /Correct/)
  const find = button(page, 'Trouver ma charge')
  const keep = button(page, 'Garder et continuer')
  const cardio = button(page, 'Cardio fait')
  const finish = button(page, 'Terminer la séance')
  const any = ready.or(find).or(keep).or(validate).or(answer).or(cardio).or(finish)
  while (!(await finish.isVisible())) {
    const before = await page.locator('main').innerText()
    await any.first().click()
    await expect.poll(() => page.locator('main').innerText()).not.toBe(before)
  }
  await finish.click()
  await expect(page.getByRole('heading', { level: 1, name: 'Séance terminée' })).toBeVisible()
}

test('une semaine d’usage : les jours passent, une séance manquée est rattrapée', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.clock.setFixedTime(new Date('2027-01-04T10:00:00'))
  await page.goto('./')
  await button(page, 'Commencer').click()
  await button(page, 'Femme').click()
  await page.getByLabel('Année de naissance').fill('1980')
  await page.getByLabel('Taille').fill('170')
  await page.getByLabel('Poids').fill('70')
  await button(page, 'Continuer').click()
  await button(page, 'Perte de graisse').click()
  for (let step = 0; step < 4; step++) await button(page, 'Continuer').click()
  await button(page, 'Créer mon programme').click()
  await button(page, 'Repas').click()
  await button(page, 'Créer mon menu').click()
  await expect(page.getByText('Ce soir')).toBeVisible()

  // Lundi : première séance.
  await button(page, "Aujourd'hui").click()
  // Le calibrage a son propre test.
  await page.getByRole('button', { name: 'Passer le calibrage' }).click()
  await page.getByRole('button', { name: /^Toucher encore/ }).click()
  await train(page)
  await expect(page.getByText('Prochaine séance : mercredi 6 janvier, Corps entier B.')).toBeVisible()
  await button(page, 'Enregistrer').click()
  await expect(page.getByText('Séance du jour faite ✓')).toBeVisible()

  // Mardi, sans fermer l'app : tout l'écran change de jour.
  await comeBack(page, '2027-01-05T09:00:00')
  await expect(page.getByText('Séance du jour faite ✓')).toHaveCount(0)
  await expect(page.getByText(/^Demain, Corps entier B/)).toBeVisible()

  // Mercredi manqué. Vendredi, le coach et la carte parlent de la même séance.
  await comeBack(page, '2027-01-08T18:00:00')
  await expect(page.getByText('Une séance à rattraper')).toBeVisible()
  await expect(page.getByText(/^Ta séance Corps entier B t’attend toujours/)).toBeVisible()
  await train(page)
  // Celle de vendredi se décale : c'est la nouvelle date qui est annoncée.
  await expect(page.getByText('Prochaine séance : lundi 11 janvier, Corps entier A.')).toBeVisible()
  await button(page, 'Enregistrer').click()
  await expect(page.getByText(/^Lundi 11 janvier$/i)).toBeVisible()

  // La pesée est reprise dans les réponses.
  await button(page, 'Progression').click()
  await expect(page.getByText('Cette semaine : 2 sur 3 séances prévues.')).toBeVisible()
  await page.getByRole('button', { name: 'Corps', exact: true }).click()
  await page.getByRole('textbox', { name: 'Poids (kg)' }).fill('69,4')
  await button(page, 'Enregistrer').click()
  await expect(page.getByText('C’est noté ✓')).toBeVisible()
  await button(page, 'Profil').click()
  await button(page, 'Modifier mes réponses').click()
  await expect(page.getByLabel('Poids')).toHaveValue('69,4')
  await button(page, 'Plus tard').click()

  // Dimanche : bilan, puis nouvelle semaine.
  await button(page, "Aujourd'hui").click()
  await comeBack(page, '2027-01-10T19:00:00')
  await expect(page.getByText('Séances : 2 sur 3')).toBeVisible()
  await button(page, /^C’est lu/).click()
  await comeBack(page, '2027-01-11T08:00:00')
  await expect(page.getByText('Ta séance du jour')).toBeVisible()
  await expect(page.getByText('0 / 3 fait')).toBeVisible()
  await expect(page.getByText('Sauvegarde tes données')).toBeVisible()
  expect(errors).toEqual([])
})

test('l’objectif affiché dans Progression est celui de la quête de la semaine', async ({ page }) => {
  // Programme commencé un vendredi : une seule séance cette semaine-là.
  await page.clock.setFixedTime(new Date('2027-01-08T10:00:00'))
  await page.goto('./')
  await button(page, 'Commencer').click()
  await button(page, 'Femme').click()
  await page.getByLabel('Année de naissance').fill('1980')
  await page.getByLabel('Taille').fill('170')
  await page.getByLabel('Poids').fill('70')
  await button(page, 'Continuer').click()
  await button(page, 'Remise en forme').click()
  for (let step = 0; step < 4; step++) await button(page, 'Continuer').click()
  await button(page, 'Créer mon programme').click()
  await button(page, "Aujourd'hui").click()
  await expect(page.getByText('Faire ta séance de la semaine')).toBeVisible()
  await button(page, 'Progression').click()
  await expect(page.getByText('Cette semaine : 0 sur 1 séance prévue.')).toBeVisible()
})
