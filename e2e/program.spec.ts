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
})

test('modifier les jours adapte le programme sans repartir de la semaine 1', async ({ page }) => {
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
  await expect(page.getByText(/séances à venir s’adaptent à ces réponses/)).toBeVisible()
  await page.getByRole('button', { name: 'Enregistrer' }).click()
  await expect(page.getByText(/4 séances par semaine/)).toBeVisible()
  await expect(page.getByRole('button', { name: /^Haut du corps A/ })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Semaine 1 sur 8' })).toBeVisible()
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

test('à la fin du programme, la suite garde ce qui progresse et change ce qui stagne', async ({ page }) => {
  await answer(page)
  // Toutes les séances prévues sont faites ; 8 séances notées : la presse stagne, le rowing monte.
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const open = indexedDB.open('fitcoach')
        open.onsuccess = () => {
          const tx = open.result.transaction(['sessions', 'plannedSessions'], 'readwrite')
          const planned = tx.objectStore('plannedSessions')
          planned.openCursor().onsuccess = (event) => {
            const cursor = (event.target as IDBRequest<IDBCursorWithValue | null>).result
            if (!cursor) return
            if (cursor.value.calibration) cursor.delete()
            else cursor.update({ ...cursor.value, status: 'done', date: '2001-01-01' })
            cursor.continue()
          }
          const day = 86_400_000
          for (let week = 8; week >= 1; week--) {
            const startedAt = Date.now() - week * 7 * day
            const entry = (exerciseId: string, slot: string, weightKg: number) => ({
              exerciseId, slot, sets: 3, range: [10, 15], restSeconds: 120,
              done: [0, 1, 2].map((n) => ({ weightKg, reps: 12, at: startedAt + n * 160_000 })),
            })
            tx.objectStore('sessions').add({
              date: new Date(startedAt).toLocaleDateString('sv-SE'), name: 'Corps entier A', templateKey: 'corps-a', express: false,
              startedAt, endedAt: startedAt + 50 * 60_000,
              exercises: [entry('presse-cuisses', 'cuisses', 80), entry('rowing-machine', 'dos-horizontal', 60 - week * 2.5)],
            })
          }
          tx.oncomplete = () => resolve()
        }
      }),
  )
  await page.reload()
  await expect(page.getByText(/Ta suite sur mesure t’attend dans l’onglet Programme/)).toBeVisible()
  await page.getByRole('button', { name: 'Programme' }).click()
  await expect(page.getByRole('heading', { name: 'Ta suite sur mesure' })).toBeVisible()
  await expect(page.getByText(/« Presse à cuisses » : 0 % de force sur tes 8 dernières séances, ça ne bouge plus\. « .+ » prend sa place/)).toBeVisible()
  await page.getByText('Ce que je garde, et pourquoi').click()
  await expect(page.getByText(/« Rowing machine poitrine appuyée » : \+\d+ % de force sur tes 8 dernières séances\. Je le garde\./)).toBeVisible()
  await expect(page.getByText(/Moins de 4 séances, pas assez pour juger : je garde « Développé/)).toBeVisible()
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT, fullPage: true })
  await page.getByRole('button', { name: 'Lancer ce programme' }).click()
  await expect(page.getByRole('heading', { name: 'Semaine 1 sur 8' })).toBeVisible()
  await page.getByRole('button', { name: /^Corps entier A/ }).click()
  await expect(page.getByText('Presse à cuisses')).toHaveCount(0)
  await expect(page.getByText(/Rowing machine poitrine appuyée/)).toBeVisible()
})
