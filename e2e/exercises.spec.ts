import { expect, test } from '@playwright/test'

test('chercher un exercice, lire sa fiche, ouvrir un remplacement', async ({ page }) => {
  await page.goto('./')
  await page.getByRole('button', { name: 'Programme' }).click()
  await page.getByRole('button', { name: 'Voir les exercices' }).click()
  await page.getByLabel('Chercher un exercice').fill('presse a cuisses')
  await page.getByRole('button', { name: /^Presse à cuisses/ }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Presse à cuisses' })).toBeVisible()
  await page.getByRole('button', { name: /^Squat gobelet/ }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Squat gobelet' })).toBeVisible()
  await page.getByRole('button', { name: 'Retour' }).click()
  await page.getByRole('button', { name: 'Retour' }).click()
  await expect(page.getByLabel('Chercher un exercice')).toHaveValue('presse a cuisses')
})
