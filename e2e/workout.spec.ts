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
  // Le calibrage a son propre test.
  await page.getByRole('button', { name: 'Passer le calibrage' }).click()
  await page.getByRole('button', { name: /^Toucher encore/ }).click()
}

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name })

async function skipApproach(page: Page) {
  await expect(page.getByRole('heading', { name: /Série d’approche 1/ })).toBeVisible()
  await button(page, 'Sans approche').click()
}

/** Cherche la charge si elle est inconnue, valide toutes les séries, puis donne le ressenti. */
async function doExercise(page: Page) {
  const find = button(page, 'Trouver ma charge')
  const ready = button(page, 'Je suis en place')
  const validate = button(page, /^Valider la série/)
  await expect(find.or(ready).or(validate)).toBeVisible()
  if (await ready.isVisible()) await ready.click()
  if (await find.isVisible()) {
    await find.click()
    await button(page, 'Correct').click()
    await button(page, 'Garder et continuer').click()
    // La série d'essai à la bonne charge compte comme première série.
    await expect(button(page, 'Valider la série 2')).toBeVisible()
  }
  await expect(validate).toBeVisible()
  const series = page.getByRole('list', { name: 'Séries' })
  const sets = await series.getByRole('listitem').count()
  for (let i = (await series.getByText('✓').count()) + 1; i <= sets; i++) {
    await button(page, `Valider la série ${i}`).click()
    await expect(series.getByText('✓')).toHaveCount(i)
  }
  await button(page, 'Correct').click()
}

/** Séance terminée enregistrée directement dans la base : [charge, répétitions] identiques sur 3 séries. */
async function addPastSession(page: Page, daysAgo: number, exerciseId: string, weightKg: number, reps: number, hard = false) {
  await page.evaluate(
    async ({ daysAgo, exerciseId, weightKg, reps, hard }) => {
      const date = new Date(Date.now() - daysAgo * 86_400_000)
      const at = date.getTime()
      const session = {
        date: date.toISOString().slice(0, 10), name: '', templateKey: '', express: false, startedAt: at, endedAt: at + 1, ...(hard && { feeling: 'dur' }),
        exercises: [{ exerciseId, slot: 'cuisses', sets: 3, range: [10, 15], restSeconds: 90, feeling: 'correct', done: Array(3).fill({ weightKg, reps, at }) }],
      }
      await new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('fitcoach')
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const tx = open.result.transaction('sessions', 'readwrite')
          tx.objectStore('sessions').add(session)
          tx.oncomplete = () => {
            open.result.close()
            resolve()
          }
          tx.onerror = () => reject(tx.error)
        }
      })
    },
    { daysAgo, exerciseId, weightKg, reps, hard },
  )
}

test('la charge monte après une séance réussie', async ({ page }) => {
  await createProgram(page)
  await addPastSession(page, 5, 'presse-cuisses', 40, 15)
  await page.reload()
  await button(page, 'Voir la séance').click()
  await expect(page.getByText('Objectif : 45 kg')).toBeVisible()
  await button(page, 'Commencer la séance').click()
  await button(page, /^En forme/).click()
  await button(page, 'Échauffement fait').click()
  await skipApproach(page)
  await expect(page.getByText(/on monte à 45 kg/)).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'Charge (kg)' })).toHaveValue('45')
  for (let i = 1; i <= 3; i++) {
    await page.getByRole('textbox', { name: 'Répétitions' }).fill('15')
    await button(page, `Valider la série ${i}`).click()
  }
  await button(page, 'Correct').click()
  await button(page, 'Déroulé').click()
  await button(page, 'Terminer la séance').click()
  await expect(page.getByText('Presse à cuisses : 50 kg')).toBeVisible()
})

test('à plat au lancement : la séance part allégée', async ({ page }) => {
  await createProgram(page)
  await addPastSession(page, 5, 'presse-cuisses', 40, 15)
  await page.reload()
  await button(page, 'Commencer la séance').click()
  await expect(page.getByRole('heading', { level: 1, name: 'Ta forme du jour' })).toBeVisible()
  await button(page, 'Retour').click()
  await button(page, 'Commencer la séance').click()
  await button(page, /^À plat/).click()
  await button(page, 'Échauffement fait').click()
  await skipApproach(page)
  await expect(page.getByText(/Séance allégée : 3\d/)).toBeVisible()
  await expect(page.getByRole('list', { name: 'Séries' }).getByRole('listitem')).toHaveCount(2)
})

test('deux séances dures : le coach propose d’alléger la suivante, et elle l’est', async ({ page }) => {
  await createProgram(page)
  await addPastSession(page, 5, 'presse-cuisses', 40, 12, true)
  await addPastSession(page, 2, 'presse-cuisses', 40, 12, true)
  await page.reload()
  await button(page, 'Alléger la prochaine séance').click()
  await expect(page.getByText(/C’est fait/)).toContainText('Prochaine séance allégée')
  await expect(page.getByText(/Séance allégée, comme convenu/)).toBeVisible()
  await button(page, 'Commencer la séance').click()
  await button(page, /^En forme/).click()
  await button(page, 'Échauffement fait').click()
  await skipApproach(page)
  await expect(page.getByText(/Séance allégée : 3\d/)).toBeVisible()
})

test('après 3 semaines sans séance, la charge est allégée', async ({ page }) => {
  await createProgram(page)
  await addPastSession(page, 21, 'presse-cuisses', 40, 15)
  await page.reload()
  await button(page, 'Commencer la séance').click()
  await button(page, /^En forme/).click()
  await button(page, 'Échauffement fait').click()
  await skipApproach(page)
  await expect(page.getByText(/On reprend en douceur à 35 kg/)).toBeVisible()
})

test('une séance complète : séries, repos après mise en veille, remplacement, résumé, records', async ({ page }) => {
  await page.clock.install()
  await createProgram(page)
  await button(page, 'Commencer la séance').click()
  await button(page, /^En forme/).click()
  await button(page, 'Échauffement fait').click()

  // Première fois : crans et réglages de la machine, puis séries d'essai.
  await expect(page.getByText('1. Installe-toi')).toBeVisible()
  await button(page, '5 kg').last().click()
  await page.getByLabel(/^Réglage du siège/).fill('siège 4')
  await button(page, 'Trouver ma charge').click()
  await expect(page.getByText('Règle la charge sur 30 kg et fais 10 répétitions.')).toBeVisible()
  await button(page, 'Facile').click()
  await expect(page.getByText(/Repose-toi jusqu’au signal. Règle la charge sur 35 kg/)).toBeVisible()
  await expect(page.getByRole('timer')).toHaveText(/0:5\d|1:00/)
  // Quitter l'app pendant les essais ne fait rien perdre.
  await page.reload()
  await expect(page.getByText(/Règle la charge sur 35 kg/)).toBeVisible()
  await button(page, 'Correct').click()
  await expect(page.getByText('Ta charge de départ : 35 kg')).toBeVisible()
  await button(page, 'Garder et continuer').click()
  await expect(page.getByText('✓ 35 kg × 10 rép.')).toBeVisible()

  const charge = page.getByRole('textbox', { name: 'Charge (kg)' })
  await expect(charge).toHaveValue('35')
  await charge.fill('')
  await button(page, 'Valider la série 2').click()
  await expect(page.getByRole('alert')).toHaveText('Indique la charge avant de valider.')
  await button(page, 'Annuler la dernière série').click()
  await expect(button(page, 'Tes réglages : siège 4')).toBeVisible()
  await charge.fill('35')
  await button(page, 'Valider la série 1').click()
  await expect(page.getByRole('timer')).toHaveText(/1:5\d|2:00/)

  // L'app en veille une minute, puis rechargée : le chrono et la série sont toujours là.
  await page.clock.fastForward('01:00')
  await page.reload()
  await expect(page.getByRole('timer')).toHaveText(/0:5\d|1:00/)
  await expect(page.getByText('✓ 35 kg × 10 rép.')).toBeVisible()
  await page.clock.fastForward('01:05')
  await expect(page.getByText('Repos terminé')).toBeVisible()
  await button(page, 'Annuler la dernière série').click()

  // Remplacer puis revenir au déroulé.
  const title = await page.getByRole('heading', { level: 1 }).textContent()
  await button(page, 'Remplacer').click()
  await page.locator('button.row').first().click()
  await expect(page.getByRole('heading', { level: 1 })).not.toHaveText(title!)

  let count = 0
  while (await button(page, /^Valider la série|^Je suis en place|^Trouver ma charge/).isVisible()) {
    await doExercise(page)
    count++
  }
  expect(count).toBeGreaterThanOrEqual(4)
  await button(page, 'Cardio fait').click()
  await button(page, 'Terminer la séance').click()
  await expect(page.getByRole('heading', { level: 1, name: 'Séance terminée' })).toBeVisible()
  await button(page, 'Facile').click()
  await button(page, 'Tu portes une montre ? Ajouter les calories').click()
  await page.getByRole('textbox', { name: 'Calories de la montre' }).fill('250')
  await button(page, 'Enregistrer').click()
  await expect(page.getByText('Séance du jour faite ✓').or(page.getByText('Ta prochaine séance'))).not.toHaveCount(0)
  await expect(button(page, 'Reprendre la séance')).toHaveCount(0)

  // La fois suivante : valeurs préremplies et record signalé.
  await button(page, 'Programme').click()
  await button(page, /^Corps entier A/).last().click()
  await button(page, 'Commencer la séance').click()
  await button(page, /^En forme/).click()
  await button(page, 'Échauffement fait').click()
  // Le premier exercice avait été remplacé : on prend le deuxième, qui a un historique.
  await button(page, 'Déroulé').click()
  await page.locator('button.row').nth(1).click()
  await skipApproach(page)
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
  await button(page, /^En forme/).click()
  await button(page, 'Échauffement fait').click()
  await button(page, 'Déroulé').click()
  await expect(page.getByText('0 / 2 séries')).toHaveCount(3)
  await button(page, 'Quitter').click()
  await button(page, /^Mettre en pause/).click()
  await button(page, 'Reprendre la séance').click()
  await button(page, 'Passer').click()
  await button(page, 'Déroulé').click()
  await expect(page.getByText('0 / 2 séries · passé')).toBeVisible()
  await button(page, 'Quitter').click()
  await button(page, 'Abandonner la séance').click()
  await button(page, 'Toucher encore pour tout effacer').click()
  await expect(button(page, 'Commencer la séance')).toBeVisible()
})

test('après des séries : revenir en arrière, puis abandonner depuis Aujourd’hui sans rien garder', async ({ page }) => {
  await createProgram(page)
  await button(page, 'Commencer la séance').click()
  await button(page, /^En forme/).click()
  const title = page.getByRole('heading', { level: 1 })
  await button(page, 'Échauffement fait').click()
  await button(page, 'Revenir en arrière').click()
  await expect(title).toHaveText('Échauffement')
  await button(page, 'Échauffement fait').click()
  await expect(page.getByText('1. Installe-toi')).toBeVisible()
  const first = await title.textContent()
  await button(page, 'Passer').click()
  await expect(title).not.toHaveText(first!)
  await button(page, 'Revenir en arrière').click()
  await expect(title).toHaveText(first!)

  await button(page, 'Trouver ma charge').click()
  await button(page, 'Correct').click()
  await button(page, 'Annuler ma dernière réponse').click()
  await button(page, 'Correct').click()
  await button(page, 'Garder et continuer').click()
  await button(page, 'Valider la série 2').click()
  await expect(button(page, 'Valider la série 3')).toBeVisible()
  await button(page, 'Revenir en arrière').click()
  await expect(button(page, 'Valider la série 2')).toBeVisible()

  // Une séance bloquée avec des séries faites, comme après une mise à jour.
  await button(page, 'Quitter').click()
  await button(page, /^Mettre en pause/).click()
  await button(page, 'Abandonner la séance').click()
  await button(page, 'Toucher encore : rien ne sera gardé').click()
  await expect(button(page, 'Reprendre la séance')).toHaveCount(0)
  await expect(button(page, 'Commencer la séance')).toBeVisible()
  await expect(page.getByText('Séance du jour faite ✓')).toHaveCount(0)
  await expect(page.getByText(/0 \/ \d+ XP/).first()).toBeVisible()
  await button(page, 'Commencer la séance').click()
  await button(page, /^En forme/).click()
  await button(page, 'Échauffement fait').click()
  await expect(page.getByText(/La dernière fois/)).toHaveCount(0)
})

test('30 minutes aujourd’hui, puis « Retour » après rechargement retire la dernière série', async ({ page }) => {
  await createProgram(page)
  await addPastSession(page, 5, 'presse-cuisses', 40, 12)
  await page.reload()
  await button(page, '30 min').click()
  await button(page, 'Commencer la séance').click()
  await button(page, /^En forme/).click()
  await button(page, 'Échauffement fait').click()
  await skipApproach(page)
  await button(page, 'Déroulé').click()
  expect(await page.locator('button.row').count()).toBeLessThan(6)
  await button(page, 'Fermer').click()
  await button(page, 'Valider la série 1').click()
  const done = page.getByRole('list', { name: 'Séries' }).getByText('✓')
  await expect(done).toHaveCount(1)
  await page.reload()
  await button(page, 'Revenir en arrière').click()
  await expect(done).toHaveCount(0)
  await expect(button(page, 'Revenir en arrière')).toHaveCount(0)
})

test('séries d’approche sur le premier exercice : charges arrondies, sans XP ni série notée', async ({ page }) => {
  await createProgram(page)
  await addPastSession(page, 5, 'presse-cuisses', 40, 12)
  await page.reload()
  await button(page, 'Commencer la séance').click()
  await button(page, /^En forme/).click()
  await button(page, 'Échauffement fait').click()
  await expect(page.getByText(/Règle la charge sur 20 kg et fais 8 répétitions/)).toBeVisible()
  await button(page, 'Approche faite').click()
  await expect(page.getByRole('timer')).toHaveText(/1:00|0:5\d/)
  await expect(page.getByText(/Règle la charge sur 30 kg et fais 4 répétitions/)).toBeVisible()
  await button(page, 'Revenir en arrière').click()
  await expect(page.getByRole('heading', { name: 'Série d’approche 1 sur 2' })).toBeVisible()
  await button(page, 'Approche faite').click()
  await button(page, 'Approche faite').click()
  await expect(button(page, 'Valider la série 1')).toBeVisible()
  await expect(page.getByRole('list', { name: 'Séries' }).getByText('✓')).toHaveCount(0)
  await expect(page.getByText('+5 XP')).toHaveCount(0)
})
