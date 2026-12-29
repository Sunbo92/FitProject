import { expect, test, type Page } from '@playwright/test'

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name })

/** Profil à 3 séances de 45 min et, dans la base, 5 semaines de séances aux jours prévus sauf le vendredi. */
async function setup(page: Page, loaded = false) {
  await page.goto('./')
  await button(page, 'Commencer').click()
  await button(page, 'Femme').click()
  await page.getByLabel('Année de naissance').fill('1980')
  await page.getByLabel('Taille').fill('170')
  await page.getByLabel('Poids').fill('70')
  await button(page, 'Continuer').click()
  await button(page, 'Remise en forme').click()
  for (let step = 0; step < 4; step++) await button(page, 'Continuer').click()
  await button(page, 'Créer mon programme').click()
  await expect(page.getByRole('heading', { level: 1, name: 'Programme' })).toBeVisible()

  await page.evaluate(
    (loaded) =>
      new Promise<void>((resolve) => {
        const open = indexedDB.open('fitcoach')
        open.onsuccess = () => {
          const tx = open.result.transaction('sessions', 'readwrite')
          const day = 86_400_000
          const monday = new Date()
          monday.setHours(12, 0, 0, 0)
          monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7))
          for (let week = 1; week <= 5; week++) {
            for (const offset of [0, 2]) {
              const startedAt = monday.getTime() - week * 7 * day + offset * day
              const date = new Date(startedAt).toLocaleDateString('sv-SE')
              // Avec charges : les pectoraux progressent chaque lundi, le dos stagne chaque mercredi.
              const exercise = {
                exerciseId: offset === 0 ? 'chest-press' : 'rowing-machine', slot: 'pectoraux', sets: 3, range: [10, 15], restSeconds: 120,
                done: [{ weightKg: offset === 0 ? 70 - week * 5 : 40, reps: 12, at: startedAt }],
              }
              tx.objectStore('sessions').add({
                date, name: 'Séance', templateKey: 'corps-a', express: false, startedAt, endedAt: startedAt + 45 * 60_000, exercises: loaded ? [exercise] : [],
              })
            }
          }
          tx.oncomplete = () => resolve()
        }
      }),
    loaded,
  )
  await page.reload()
}

test('appliquer un conseil change les jours et le note au journal', async ({ page }) => {
  await setup(page)
  await button(page, 'Passer à 2 séances').click()
  await expect(page.getByText(/repartira de la semaine 1/)).toBeVisible()
  await button(page, 'Confirmer').click()
  await expect(page.getByText(/C’est fait/)).toContainText('lundi, mercredi, vendredi → lundi, mercredi')

  await button(page, 'Profil').click()
  await expect(page.getByText(/lundi, mercredi · 45|lundi, mercredi · 60/)).toBeVisible()
  await button(page, 'Ouvrir').click()
  await expect(page.getByRole('heading', { level: 1, name: 'Ce que je sais de toi' })).toBeVisible()
  await expect(page.getByText('45 min', { exact: true })).toBeVisible()
  await expect(page.getByText(/Appliqué/)).toBeVisible()
  await button(page, 'Retour').click()
  await expect(page.getByRole('heading', { level: 1, name: 'Profil' })).toBeVisible()
})

test('« Plus tard » masque le conseil, même après rechargement', async ({ page }) => {
  await setup(page)
  await expect(page.getByRole('heading', { name: 'Un rythme qui te ressemble' })).toBeVisible()
  await button(page, 'Plus tard').first().click()
  await expect(page.getByRole('heading', { name: 'Un rythme qui te ressemble' })).toBeHidden()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Aujourd\'hui' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Un rythme qui te ressemble' })).toBeHidden()
})

test('une série de plus pour le groupe en retard s’inscrit dans le programme', async ({ page }) => {
  await setup(page, true)
  await expect(page.getByRole('heading', { name: 'Tes points forts, ton point faible' })).toBeVisible()
  await expect(page.getByText(/pectoraux \+\d+ % de force, dos \+0 %/)).toBeVisible()
  await button(page, 'Ajouter une série').click()
  await expect(page.getByText(/C’est fait/)).toContainText('Rowing machine poitrine appuyée passe de 3 à 4 séries')
  await expect(page.getByRole('heading', { name: 'Tes points forts, ton point faible' })).toBeHidden()

  await button(page, 'Programme').click()
  await button(page, /^Corps entier A/).last().click()
  await expect(page.getByText(/4 × \d+ à \d+ répétitions/).first()).toBeVisible()
})
