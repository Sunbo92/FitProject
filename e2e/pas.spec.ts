import { expect, test } from '@playwright/test'

test('les pas se collent depuis le presse-papiers ou se saisissent', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await page.goto('./')
  await button('Commencer').click()
  await button('Femme').click()
  await page.getByLabel('Année de naissance').fill('1980')
  await page.getByLabel('Taille').fill('170')
  await page.getByLabel('Poids').fill('70')
  await button('Continuer').click()
  await button('Remise en forme').click()
  for (let step = 0; step < 4; step++) await button('Continuer').click()
  await button('Créer mon programme').click()
  await button("Aujourd'hui").click()

  const card = page.locator('section', { has: page.getByRole('heading', { name: 'Pas du jour' }) })
  await page.evaluate(() => navigator.clipboard.writeText('une adresse copiée ailleurs'))
  await button('Coller mes pas').click()
  await expect(card.getByRole('status')).toContainText('n’est pas un nombre de pas')

  for (const nothing of ['', '0']) {
    await page.evaluate((text) => navigator.clipboard.writeText(text), nothing)
    await button('Coller mes pas').click()
    await expect(card.getByRole('status')).toContainText('rien à coller')
  }

  await page.evaluate(() => navigator.clipboard.writeText('2 324'))
  await button('Coller mes pas').click()
  await expect(card.getByRole('status')).toContainText('pas notés ✓')
  await expect(card.getByText('2324 / 7000 pas')).toBeVisible()

  await button('Saisir à la main').click()
  await card.getByLabel('Nombre de pas').fill('8100')
  await button('Enregistrer').click()
  await expect(card.getByText('Objectif du jour atteint')).toBeVisible()
  await page.screenshot({ path: test.info().outputPath('pas.png'), fullPage: true })
})
