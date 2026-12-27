import { expect, test, type Page } from '@playwright/test'

async function createProgram(page: Page) {
  await page.goto('./')
  await page.getByRole('button', { name: 'Commencer', exact: true }).click()
  await page.getByRole('button', { name: 'Femme' }).click()
  await page.getByLabel('Année de naissance').fill('1980')
  await page.getByLabel('Taille').fill('170')
  await page.getByLabel('Poids').fill('70')
  const next = () => page.getByRole('button', { name: 'Continuer' }).click()
  await next()
  await page.getByRole('button', { name: 'Remise en forme' }).click()
  for (let step = 0; step < 4; step++) await next()
  await page.getByRole('button', { name: 'Créer mon programme' }).click()
  await page.getByRole('button', { name: "Aujourd'hui" }).click()
}

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name })

/** Valide toutes les séries de l'exercice affiché, puis donne le ressenti. */
async function doExercise(page: Page) {
  const validate = button(page, /^Valider la série/)
  await expect(validate).toBeVisible()
  const load = page.getByRole('textbox', { name: /kg|Aide/i })
  if ((await load.count()) && (await load.inputValue()) === '') await load.fill('22,5')
  const sets = await page.getByRole('list', { name: 'Séries' }).getByRole('listitem').count()
  for (let i = 1; i <= sets; i++) {
    await button(page, `Valider la série ${i}`).click()
  }
  await button(page, 'Correct').click()
}

test('une séance complète : séries, repos après mise en veille, remplacement, résumé, records', async ({ page }) => {
  await page.clock.install()
  await createProgram(page)
  await button(page, 'Commencer la séance').click()
  await button(page, 'Échauffement fait').click()

  await button(page, /^Valider la série 1/).click()
  await expect(page.getByRole('alert')).toHaveText('Indique la charge avant de valider.')
  await page.getByRole('textbox', { name: 'Charge (kg)' }).fill('40')
  await button(page, 'Valider la série 1').click()
  await expect(page.getByRole('timer')).toHaveText(/1:5\d|2:00/)
  await expect(page.getByRole('textbox', { name: 'Charge (kg)' })).toHaveValue('40')

  // L'app en veille une minute, puis rechargée : le chrono et la série sont toujours là.
  await page.clock.fastForward('01:00')
  await page.reload()
  await expect(page.getByRole('timer')).toHaveText(/0:5\d|1:00/)
  await expect(page.getByText('✓ 40 kg × 10 rép.')).toBeVisible()
  await page.clock.fastForward('01:05')
  await expect(page.getByText('Repos terminé')).toBeVisible()
  await button(page, 'Annuler la dernière série').click()

  // Remplacer puis revenir au déroulé.
  const title = await page.getByRole('heading', { level: 1 }).textContent()
  await button(page, 'Remplacer').click()
  await page.locator('button.row').first().click()
  await expect(page.getByRole('heading', { level: 1 })).not.toHaveText(title!)

  let count = 0
  while (await button(page, /^Valider la série/).isVisible()) {
    await doExercise(page)
    count++
  }
  expect(count).toBeGreaterThanOrEqual(4)
  await button(page, 'Cardio fait').click()
  await button(page, 'Terminer la séance').click()
  await expect(page.getByRole('heading', { level: 1, name: 'Séance terminée' })).toBeVisible()
  await button(page, 'Facile').click()
  await page.getByRole('textbox', { name: 'Calories de la montre (facultatif)' }).fill('250')
  await button(page, 'Enregistrer').click()
  await expect(page.getByText('Séance du jour faite ✓').or(page.getByText('Ta prochaine séance'))).not.toHaveCount(0)
  await expect(button(page, 'Reprendre la séance')).toHaveCount(0)

  // La fois suivante : valeurs préremplies et record signalé.
  await button(page, 'Programme').click()
  await button(page, /^Corps entier A/).last().click()
  await button(page, 'Commencer la séance').click()
  await button(page, 'Échauffement fait').click()
  // Le premier exercice avait été remplacé : on prend le deuxième, qui a un historique.
  await button(page, 'Déroulé').click()
  await page.locator('button.row').nth(1).click()
  await expect(page.getByText(/La dernière fois/)).toBeVisible()
  const load = page.getByRole('textbox', { name: /kg|Aide/i })
  await expect(load).not.toHaveValue('')
  await button(page, /^Plus : (Charge|Kg)/).click()
  await button(page, 'Valider la série 1').click()
  await expect(page.getByText('Nouveau record personnel !')).toBeVisible()
})

test('la version express : 3 exercices de 2 séries, et on peut quitter puis reprendre', async ({ page }) => {
  await createProgram(page)
  await button(page, 'Express 20 min').click()
  await button(page, 'Échauffement fait').click()
  await button(page, 'Déroulé').click()
  await expect(page.getByText('0 / 2 séries')).toHaveCount(3)
  await button(page, 'Quitter').click()
  await button(page, 'Reprendre la séance').click()
  await button(page, 'Passer').click()
  await button(page, 'Déroulé').click()
  await expect(page.getByText('0 / 2 séries · passé')).toBeVisible()
  await button(page, 'Annuler la séance').click()
  await button(page, 'Toucher encore pour annuler la séance').click()
  await expect(button(page, 'Commencer la séance')).toBeVisible()
})
