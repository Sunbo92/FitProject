import { expect, test, type Page } from '@playwright/test'

async function next(page: Page) {
  await page.getByRole('button', { name: 'Continuer' }).click()
}

async function answer(page: Page) {
  await page.goto('./')
  await page.getByRole('button', { name: 'Commencer' }).click()
  await page.getByRole('button', { name: 'Femme' }).click()
  await page.getByLabel('Année de naissance').fill('1980')
  await page.getByLabel('Taille').fill('170')
  await page.getByLabel('Poids').fill('70,5')
  await next(page)
  await page.getByRole('button', { name: 'Remise en forme' }).click()
  await page.getByLabel('Pourquoi').fill('Monter les escaliers sans souffler')
  await next(page)
  await expect(page.getByRole('heading', { level: 1, name: 'Tes séances' })).toBeVisible()
  await next(page)
  await next(page)
  await page.getByRole('button', { name: 'Épaules' }).click()
  await next(page)
  await page.getByRole('button', { name: 'Créer mon programme' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Programme' })).toBeVisible()
}

test('répondre au questionnaire crée un programme adapté, conservé après rechargement', async ({ page }) => {
  await answer(page)
  await expect(page.getByRole('heading', { name: 'Semaine 1 sur 8' })).toBeVisible()
  await page.getByRole('button', { name: /^Corps entier B/ }).click()
  await expect(page.getByText(/« Développé épaules à la machine », déconseillé pour : épaules/)).toBeVisible()
  await page.getByRole('button', { name: /Hip thrust à la machine/ }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Hip thrust à la machine' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('button', { name: 'Commencer le calibrage' })).toBeVisible()
  await expect(page.getByText('Monter les escaliers sans souffler')).toBeVisible()
})

test('modifier les jours recalcule le programme', async ({ page }) => {
  await answer(page)
  await page.getByRole('button', { name: 'Profil' }).click()
  await page.getByRole('button', { name: 'Modifier mes réponses' }).click()
  await expect(page.getByLabel('Poids')).toHaveValue('70,5')
  await next(page)
  await next(page)
  await page.getByRole('button', { name: 'Samedi' }).click()
  await next(page)
  await next(page)
  await next(page)
  await expect(page.getByText(/séances à venir seront remplacées/)).toBeVisible()
  await page.getByRole('button', { name: 'Enregistrer' }).click()
  await expect(page.getByText(/4 séances par semaine/)).toBeVisible()
  await expect(page.getByRole('button', { name: /^Haut du corps A/ })).toBeVisible()
})

test('une réponse manquante bloque l’étape et s’explique', async ({ page }) => {
  await page.goto('./')
  await page.getByRole('button', { name: 'Commencer' }).click()
  await next(page)
  await expect(page.getByText('Choisis une réponse.')).toBeVisible()
  await expect(page.getByText('Entre 120 et 230 cm')).toBeVisible()
  await page.getByRole('button', { name: 'Plus tard' }).click()
  await expect(page.getByRole('heading', { level: 1, name: "Aujourd'hui" })).toBeVisible()
})
