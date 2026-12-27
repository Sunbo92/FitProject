import { expect, test } from '@playwright/test'

const TABS = ["Aujourd'hui", 'Programme', 'Progression', 'Repas', 'Profil']

test('les cinq onglets s’affichent', async ({ page }) => {
  await page.goto('./')
  for (const name of TABS) {
    await page.getByRole('button', { name }).click()
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible()
  }
  await expect(page.getByText('Base locale prête')).toBeVisible()
})

test('l’app s’ouvre hors ligne', async ({ page, context }) => {
  await page.goto('./')
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.reload()
  await context.setOffline(true)
  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: "Aujourd'hui" })).toBeVisible()
})

test('l’essai d’écran allumé démarre et s’arrête', async ({ page }) => {
  await page.goto('./')
  await page.getByRole('button', { name: 'Profil' }).click()
  await page.getByRole('button', { name: 'Lancer l’essai' }).click()
  await expect(page.getByText('0:01')).toBeVisible()
  await page.getByRole('button', { name: 'Arrêter' }).click()
  await expect(page.getByText('Inactif')).toBeVisible()
})
