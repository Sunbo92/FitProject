import { expect, test, type Page } from '@playwright/test'

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name })

async function createProgram(page: Page) {
  await page.goto('./')
  await page.getByRole('button', { name: 'Commencer', exact: true }).click()
  await button(page, 'Femme').click()
  await page.getByLabel('Année de naissance').fill('1980')
  await page.getByLabel('Taille').fill('170')
  await page.getByLabel('Poids').fill('70')
  const next = () => button(page, 'Continuer').click()
  await next()
  await button(page, 'Remise en forme').click()
  for (let step = 0; step < 4; step++) await next()
  await button(page, 'Créer mon programme').click()
  await button(page, "Aujourd'hui").click()
  // Le calibrage a son propre test.
  await page.getByRole('button', { name: 'Passer le calibrage' }).click()
  await page.getByRole('button', { name: /^Toucher encore/ }).click()
}

test('une séance rapporte de l’XP, un succès et fait avancer la quête', async ({ page }) => {
  // Un lundi, pour que la semaine ait ses 3 séances.
  await page.clock.setFixedTime(new Date('2027-01-04T10:00:00'))
  await createProgram(page)
  await expect(page.getByText('Le mot du coach')).toBeVisible()
  await expect(page.getByText('Faire tes 3 séances de la semaine')).toBeVisible()
  await expect(page.getByText('0 / 3 fait')).toBeVisible()
  // La première pesée du questionnaire.
  await expect(page.getByText('20 / 250 XP')).toBeVisible()

  await button(page, 'Express 20 min').click()
  await button(page, /^En forme/).click()
  await button(page, 'Échauffement fait').click()
  await button(page, 'Trouver ma charge').click()
  await button(page, 'Correct').click()
  await button(page, 'Garder et continuer').click()
  await expect(button(page, 'Valider la série 2')).toBeVisible()
  await expect(page.getByText('+5 XP')).toBeVisible()
  await button(page, 'Déroulé').click()
  await button(page, 'Terminer la séance').click()
  await expect(page.getByRole('heading', { name: '+65 XP' })).toBeVisible()
  await expect(page.getByText('Premier pas')).toBeVisible()
  await button(page, 'Enregistrer').click()

  await expect(page.getByText('85 / 250 XP')).toBeVisible()
  await expect(page.getByText('1 / 3 fait')).toBeVisible()
  // Déjà fêté en fin de séance : pas annoncé une seconde fois.
  await expect(page.getByText('Premier pas')).toHaveCount(0)

  await button(page, 'Progression').click()
  await button(page, 'Héros').click()
  await expect(page.getByRole('progressbar', { name: 'Jambes et fessiers' })).toHaveAttribute('aria-valuenow', '1')
  await expect(page.getByText('Premier pas')).toBeVisible()

  // Supprimer la séance retire son XP.
  await button(page, 'Séances').click()
  await page.locator('button.row').first().click()
  await button(page, 'Supprimer cette séance').click()
  await button(page, 'Toucher encore pour supprimer définitivement').click()
  await button(page, "Aujourd'hui").click()
  await expect(page.getByText('20 / 250 XP')).toBeVisible()
})

test('le bilan du dimanche se lit une fois et rapporte 20 XP', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2027-01-08T10:00:00'))
  await createProgram(page)
  await button(page, 'Express 20 min').click()
  await button(page, /^En forme/).click()
  await button(page, 'Échauffement fait').click()
  await button(page, 'Trouver ma charge').click()
  await button(page, 'Correct').click()
  await button(page, 'Garder et continuer').click()
  await expect(button(page, 'Valider la série 2')).toBeVisible()
  await button(page, 'Déroulé').click()
  await button(page, 'Terminer la séance').click()
  await button(page, 'Enregistrer').click()
  // Séance enregistrée et retour à l'accueil, avant de recharger.
  await expect(page.getByText('Séance du jour faite ✓')).toBeVisible()
  await expect(page.getByText('235 / 250 XP')).toBeVisible()
  await expect(page.getByText('Bilan de la semaine')).toHaveCount(0)

  await page.clock.setFixedTime(new Date('2027-01-10T10:00:00'))
  await page.reload()
  await expect(page.getByText('Séances : 1 sur 1, semaine réussie ✓')).toBeVisible()
  await button(page, /^C’est lu/).click()
  await expect(page.getByText('Bilan de la semaine')).toHaveCount(0)
  // 235 XP + 20 : le niveau 2 s'annonce sur Aujourd'hui, une seule fois.
  await expect(page.getByText('Niveau 2 atteint !')).toBeVisible()
  await page.getByRole('button', { name: 'Continuer', exact: true }).click()
  await expect(page.getByText('Niveau 2 atteint !')).toHaveCount(0)
})

test('le ton du coach se règle dans le profil', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2027-01-04T10:00:00'))
  await createProgram(page)
  await button(page, 'Profil').click()
  await button(page, 'Exigeant').click()
  await expect(button(page, 'Exigeant')).toHaveAttribute('aria-pressed', 'true')
  await button(page, "Aujourd'hui").click()
  await expect(page.getByText(/tu suis les consignes/)).toBeVisible()
})
