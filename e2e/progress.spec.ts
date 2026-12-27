import { expect, test, type Page } from '@playwright/test'

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name })

async function addSession(page: Page, daysAgo: number, weightKg: number) {
  await page.evaluate(
    async ({ daysAgo, weightKg }) => {
      const date = new Date(Date.now() - daysAgo * 86_400_000)
      const at = date.getTime()
      const session = {
        date: date.toISOString().slice(0, 10), name: 'Corps entier A', templateKey: '', express: false, startedAt: at, endedAt: at + 1,
        exercises: [{ exerciseId: 'presse-cuisses', slot: 'cuisses', sets: 3, range: [10, 15], restSeconds: 90, done: Array(3).fill({ weightKg, reps: 12, at }) }],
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
    { daysAgo, weightKg },
  )
}

test('la progression reflète les séances et les mesures saisies', async ({ page }) => {
  await page.goto('./')
  await button(page, 'Progression').click()
  await expect(page.getByText('Ta première séance terminée apparaîtra ici.')).toBeVisible()
  await addSession(page, 14, 40)
  await addSession(page, 7, 45)
  await addSession(page, 0, 50)
  await page.reload()
  await button(page, 'Progression').click()

  await button(page, 'Exercices').click()
  await button(page, /^Presse à cuisses/).click()
  await expect(page.getByRole('img', { name: /3 valeurs, de 40 kg à 50 kg/ })).toBeVisible()
  await expect(page.getByText('★ 50 kg × 12')).toBeVisible()

  await button(page, 'Corps').click()
  await page.getByLabel('Poids (kg)').fill('70,5')
  await page.getByLabel('Tour de taille (cm)').fill('82')
  await button(page, 'Enregistrer').click()
  await expect(page.getByText('Poids : 70,5 kg · Tour de taille : 82 cm')).toBeVisible()
  await expect(page.getByRole('img', { name: /^Poids/ })).toBeVisible()

  await button(page, 'Séances').click()
  await page.locator('button.row').first().click()
  await expect(page.getByText('50 kg × 12 · 50 kg × 12 · 50 kg × 12')).toBeVisible()
  await button(page, 'Supprimer cette séance').click()
  await button(page, 'Toucher encore pour supprimer définitivement').click()
  await expect(page.locator('button.row')).toHaveCount(2)
})
