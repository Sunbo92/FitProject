import { expect, test, type Page } from '@playwright/test'

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name })

async function createProgram(page: Page) {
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
  await button(page, "Aujourd'hui").click()
}

test('la séance de calibrage : essais, saisie directe, interruption, résultat, puis correction', async ({ page }) => {
  await createProgram(page)

  await button(page, 'Commencer le calibrage').click()
  await button(page, 'C’est parti').click()
  const title = page.getByRole('heading', { level: 1 })
  await expect(title).toHaveText('Presse à cuisses')

  // Par essais : facile, puis dur, un cran en dessous.
  await button(page, '5 kg').last().click()
  await button(page, 'Trouver ma charge').click()
  await button(page, 'Facile').click()
  await expect(page.getByText(/Règle la charge sur 35 kg/)).toBeVisible()
  await button(page, 'Dur').click()
  await expect(page.getByText('Ta charge de départ : 30 kg')).toBeVisible()
  await button(page, 'Exercice suivant').click()

  // Par saisie directe.
  await expect(title).not.toHaveText('Presse à cuisses')
  await button(page, 'Je la connais déjà').click()
  await page.getByRole('textbox', { name: 'Charge (kg)' }).fill('40')
  await expect(page.getByText('Ta charge de travail : 35 kg')).toBeVisible()
  await button(page, 'Garder cette charge').click()

  // On quitte sans rien confirmer, et on reprend où on en était.
  await expect(button(page, 'Trouver ma charge')).toBeVisible()
  await button(page, 'Quitter').click()
  await expect(button(page, 'Reprendre la séance')).toHaveCount(0)
  await expect(page.getByText(/^2 charges trouvées sur/)).toBeVisible()
  await button(page, 'Continuer le calibrage').click()
  await expect(button(page, /^Presse à cuisses.*30 kg/)).toBeVisible()
  await button(page, 'Continuer').click()
  // L'écran de fin affiche un instant « C’est noté », le temps que la dernière charge soit relue.
  while (!/noté|charges/.test(await title.innerText())) {
    const before = await title.innerText()
    await button(page, 'Trouver ma charge').click()
    await button(page, 'Correct').click()
    await button(page, 'Exercice suivant').click()
    await expect(title).not.toHaveText(before)
  }
  await expect(title).toHaveText('Tes charges sont prêtes')
  await expect(page.getByText('+100 XP pour ta séance de calibrage.')).toBeVisible()
  await expect(page.getByText('à trouver')).toHaveCount(0)
  await expect(page.getByText('Ta première vraie séance')).toBeVisible()
  await button(page, 'Terminer').click()

  await expect(button(page, /calibrage/)).toHaveCount(0)
  await expect(page.getByText(/120 \/ \d+ XP/).first()).toBeVisible()
  await button(page, 'Voir la séance').click()
  await expect(page.getByText('Objectif : 30 kg').first()).toBeVisible()
  await button(page, 'Retour').click()

  // Mes charges : corriger, puis refaire un calibrage.
  await button(page, 'Profil').click()
  await button(page, 'Voir et corriger').click()
  await button(page, /^Presse à cuisses/).click()
  await page.getByRole('textbox', { name: 'Charge (kg)' }).fill('50')
  await button(page, 'Enregistrer').click()
  await expect(button(page, /^Presse à cuisses.*50 kg/)).toBeVisible()
  await button(page, /^Presse à cuisses/).click()
  await button(page, 'Refaire l’essai guidé').click()
  await button(page, 'Trouver ma charge').click()
  await button(page, 'Correct').click()
  await button(page, 'Garder cette charge').click()
  await expect(page.getByRole('textbox', { name: 'Charge (kg)' })).toHaveValue('30')
})

test('mes charges : estimation à la maison, puis vérification à la salle', async ({ page }) => {
  await createProgram(page)
  await button(page, 'Profil').click()
  await button(page, 'Voir et corriger').click()
  await button(page, /^Je suis à la maison/).click()
  await expect(button(page, 'Garder ces estimations')).toBeDisabled()
  await button(page, 'Jamais ou presque').click()
  await button(page, 'Ça va').click()
  await expect(page.getByText('≈ 27,5 kg')).toBeVisible()
  await button(page, 'Garder ces estimations').click()

  // L'estimation reste à vérifier : un essai trop dur fait baisser nettement.
  await button(page, /^Presse à cuisses.*environ 27,5 kg, à vérifier/).click()
  await expect(page.getByText(/^Estimation : environ 27,5 kg/)).toBeVisible()
  await button(page, 'Commencer l’essai').click()
  await button(page, 'Trouver ma charge').click()
  await expect(page.getByText(/On vérifie ton estimation/)).toBeVisible()
  await button(page, 'Dur').click()
  await expect(page.getByText(/C’était trop lourd/)).toBeVisible()
  await button(page, 'Correct').click()
  await button(page, 'Garder cette charge').click()
  await expect(page.getByText('Est-ce le bon poids ?')).toBeVisible()
  await button(page, 'Retour').click()
  await expect(button(page, /^Presse à cuisses 20 kg/)).toBeVisible()

  // Une charge déjà connue se saisit directement.
  await button(page, /^Développé à la machine/).click()
  await button(page, 'Je la connais déjà').click()
  await page.getByRole('textbox', { name: 'Charge (kg)' }).fill('20')
  await button(page, 'Garder cette charge').click()
  await expect(page.getByText('Est-ce le bon poids ?')).toBeVisible()
})
