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
  await expect(page.getByText('kcal environ')).toBeVisible()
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
  await expect(page.getByRole('heading', { level: 1, name: 'Recettes' })).toBeVisible()
})

test('compose les dîners de la semaine, en change un et garde les courses cochées', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2035-01-01T10:00:00'))
  await answer(page)
  await page.getByRole('button', { name: 'Créer mon menu' }).click()
  await page.getByRole('button', { name: 'Ma semaine' }).click()
  await expect(page.getByText(/soit 35 % de tes besoins du jour/)).toBeVisible()
  await expect(page.locator('.meal')).toHaveCount(5)

  await page.getByRole('button', { name: 'Changer : mercredi 3 janvier' }).click()
  const option = page.locator('.row').first()
  const name = (await option.innerText()).split('\n')[0]
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Changer de dîner')
  await option.click()
  await page.getByRole('button', { name: `mercredi 3 janvier ${name}` }).click()
  await expect(page.getByText(/^Pour 2 personnes\. Ta part : \d+ % du plat\.$/)).toBeVisible()
  await page.getByRole('button', { name: '‹ Menu' }).click()

  await page.getByRole('button', { name: 'Aujourd\'hui' }).click()
  await expect(page.getByRole('heading', { name: 'Ce soir au menu' })).toBeVisible()
  await page.getByRole('button', { name: 'Voir la recette' }).click()
  await page.getByRole('button', { name: '‹ Aujourd\'hui' }).click()
  await page.getByRole('button', { name: 'Repas' }).click()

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

test('le week-end, prévoit la semaine suivante, puis celle d’après', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2035-01-06T10:00:00'))
  await answer(page)
  await expect(page.getByText(/^Le week-end est libre/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Créer mon menu' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Ma semaine' }).click()
  await expect(page.getByText('Menu à partir du lundi 8 janvier.')).toBeVisible()
  await page.getByRole('button', { name: 'Créer mon menu' }).click()
  await page.getByRole('button', { name: 'Préparer la semaine suivante' }).click()
  await expect(page.getByRole('group', { name: 'Semaine' }).getByRole('button')).toHaveCount(2)
  await page.getByRole('button', { name: 'Refaire le menu' }).click()
  await page.getByRole('button', { name: 'Refaire', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Refaire le menu' })).toBeVisible()
})

test('la semaine prochaine prévue en premier n’empêche pas de prévoir celle en cours', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2027-01-05T10:00:00'))
  await answer(page)
  await page.getByRole('button', { name: 'Ma semaine' }).click()
  await page.getByRole('button', { name: 'La semaine prochaine' }).click()
  await page.getByRole('button', { name: 'Créer mon menu' }).click()
  await page.getByRole('button', { name: 'Préparer aussi cette semaine' }).click()
  await expect(page.getByText('Ce soir')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Cette semaine' })).toHaveAttribute('aria-pressed', 'true')
})

test('la journée : habitudes, dîner fait, autre jour, et tout est gardé', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2035-01-02T10:00:00'))
  await answer(page)
  await page.getByRole('button', { name: 'Créer mon menu' }).click()
  await expect(page.getByRole('heading', { name: 'Ce soir', exact: true })).toBeVisible()
  const boxes = page.getByRole('checkbox')
  await expect(boxes).toHaveCount(3)
  for (let index = 0; index < 3; index++) {
    await boxes.nth(index).click()
    await expect(boxes.nth(index)).toBeChecked()
  }
  await page.getByRole('button', { name: 'C’est fait' }).click()
  await expect(page.getByRole('heading', { name: 'Ce soir : fait ✓' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Déjeuner', exact: true })).toBeVisible()

  // Demain : dîner visible et modifiable, rien à cocher d'avance.
  await page.getByRole('button', { name: 'mercredi 3 janvier' }).click()
  await expect(page.getByRole('heading', { name: 'Dîner de mercredi' })).toBeVisible()
  await expect(boxes.first()).toBeDisabled()
  await expect(page.getByRole('button', { name: 'C’est fait' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Changer', exact: true }).click()
  await page.getByRole('button', { name: '‹ Ma journée' }).click()
  await expect(page.getByRole('heading', { name: 'Dîner de mercredi' })).toBeVisible()

  await page.reload()
  await page.getByRole('button', { name: 'Repas' }).click()
  await expect(page.getByRole('button', { name: 'mardi 2 janvier, objectifs atteints' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Ce soir : fait ✓' })).toBeVisible()
})

test('le menu retient les recettes changées et cuisinées, et suit les jours de séance', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2035-01-01T10:00:00'))
  await answer(page)
  await page.getByRole('button', { name: 'Créer mon menu' }).click()
  await page.getByRole('button', { name: 'C’est fait' }).click()
  await expect(page.getByRole('heading', { name: 'Ce soir : fait ✓' })).toBeVisible()
  const cooked = await page.locator('.mission-name, .rested p').first().innerText()
  await page.getByRole('button', { name: 'Ma semaine' }).click()
  await expect(page.getByText(/Les soirs de séance visent environ \d+ kcal et les autres \d+/)).toBeVisible()
  await expect(page.getByText(/· jour de séance$/).first()).toBeVisible()

  // La même recette, choisie puis changée deux soirs de suite.
  const change = async (day: string, name?: string) => {
    await page.getByRole('button', { name: `Changer : ${day}` }).click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Changer de dîner')
    const option = name ? page.locator('.row').filter({ hasText: name }) : page.locator('.row').first()
    const chosen = (await option.innerText()).split('\n')[0]
    await option.click()
    await expect(page.getByRole('button', { name: `${day} ${chosen}` })).toBeVisible()
    return chosen
  }
  const disliked = await change('mercredi 3 janvier')
  await change('mercredi 3 janvier')
  await expect(page.getByRole('heading', { name: 'Je ne te propose plus' })).toHaveCount(0)
  await change('jeudi 4 janvier', disliked)
  await change('jeudi 4 janvier')
  await expect(page.getByRole('heading', { name: 'Je ne te propose plus' })).toBeVisible()

  await page.getByRole('button', { name: 'Changer : vendredi 5 janvier' }).click()
  await expect(page.locator('.row').last()).toContainText(disliked)
  await expect(page.locator('.row').last()).toContainText('Écartée')
  await page.getByRole('button', { name: '‹ Menu' }).click()
  await page.getByRole('button', { name: `${disliked} Toucher pour la proposer à nouveau` }).click()
  await expect(page.getByRole('heading', { name: 'Je ne te propose plus' })).toHaveCount(0)

  await page.getByRole('button', { name: 'Préparer la semaine suivante' }).click()
  await page.getByRole('button', { name: 'Changer : lundi 8 janvier' }).click()
  await expect(page.locator('.row').filter({ hasText: cooked })).toContainText('Déjà cuisinée 1 fois')
})
