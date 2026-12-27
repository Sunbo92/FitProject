import { expect, test, type Page } from '@playwright/test'

/** Remplit le questionnaire en excluant la volaille, puis revient dans Repas. */
async function answer(page: Page) {
  await page.goto('./')
  await page.getByRole('button', { name: 'Repas' }).click()
  await page.getByRole('button', { name: 'Remplir le questionnaire' }).click()
  await page.getByRole('button', { name: 'Femme' }).click()
  await page.getByLabel('Année de naissance').fill('1990')
  await page.getByLabel('Taille').fill('170')
  await page.getByLabel('Poids').fill('65,5')
  const next = () => page.getByRole('button', { name: 'Continuer' }).click()
  await next()
  await page.getByRole('button', { name: 'Perte de graisse' }).click()
  for (let step = 0; step < 4; step++) await next()
  await page.getByRole('button', { name: 'Volaille' }).click()
  await page.getByRole('button', { name: 'Créer mon programme' }).click()
  await page.getByRole('button', { name: 'Repas' }).click()
}

test('les besoins viennent du questionnaire et les aliments exclus sont écartés', async ({ page }) => {
  await answer(page)
  await expect(page.getByRole('heading', { name: 'Tes besoins par jour' })).toBeVisible()
  await page.getByRole('button', { name: 'Recettes' }).click()
  await expect(page.getByRole('button', { name: /^Cabillaud, petits pois/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Poulet, riz/ })).toHaveCount(0)
})

test('ouvre une fiche recette et ajuste les portions', async ({ page }) => {
  await page.goto('./')
  await page.getByRole('button', { name: 'Repas' }).click()
  await page.getByRole('button', { name: 'Recettes' }).click()
  await page.getByRole('button', { name: /^Poulet, riz/ }).click()
  await expect(page.getByText('Pour 2 personnes')).toBeVisible()
  await page.getByRole('button', { name: 'Une personne de moins' }).click()
  await expect(page.getByText('Pour 1 personne')).toBeVisible()
  await page.getByRole('button', { name: '‹ Recettes' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Repas' })).toBeVisible()
})

test('compose un menu, change un repas et garde les courses cochées', async ({ page }) => {
  await answer(page)
  await page.getByRole('button', { name: 'Créer mon menu' }).click()
  await expect(page.getByText(/kcal sur \d+ et \d+ g de protéines sur \d+/)).toBeVisible()

  await page.getByRole('button', { name: 'Changer : Dîner' }).click()
  const option = page.locator('.row').first()
  const name = (await option.innerText()).split('\n')[0]
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Changer de repas')
  await option.click()
  await page.getByRole('button', { name: `Dîner ${name}` }).click()
  await expect(page.getByText(/^Pour 2 personnes\. Ta part : \d+ % du plat\.$/)).toBeVisible()
  await page.getByRole('button', { name: '‹ Menu' }).click()

  await page.getByRole('button', { name: 'Courses' }).click()
  await page.getByRole('checkbox').first().click()
  await expect(page.getByRole('checkbox').first()).toBeChecked()
  await page.getByRole('button', { name: /^En stock :/ }).first().click()
  await expect(page.getByText(/Il en faut .* pour ce menu/)).toHaveCount(1)
  await page.reload()
  await page.getByRole('button', { name: 'Repas' }).click()
  await page.getByRole('button', { name: 'Courses' }).click()
  await expect(page.getByRole('checkbox').first()).toBeChecked()
  await expect(page.getByText(/Il en faut .* pour ce menu/)).toHaveCount(1)
})

test('prépare la semaine suivante et refait un menu', async ({ page }) => {
  await answer(page)
  await page.getByRole('button', { name: 'Demain' }).click()
  await page.getByRole('button', { name: 'Créer mon menu' }).click()
  await page.getByRole('button', { name: 'Préparer la semaine suivante' }).click()
  await expect(page.getByRole('group', { name: 'Semaine' }).getByRole('button')).toHaveCount(2)
  await page.getByRole('button', { name: 'Refaire le menu' }).click()
  await page.getByRole('button', { name: 'Refaire', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Refaire le menu' })).toBeVisible()
})
