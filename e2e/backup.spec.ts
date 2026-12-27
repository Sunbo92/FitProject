import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name })

async function weigh(page: Page, kg: string) {
  await button(page, 'Progression').click()
  await button(page, 'Corps').click()
  await page.getByLabel('Poids (kg)').fill(kg)
  await button(page, 'Enregistrer').click()
  await expect(page.getByText(`Poids : ${kg} kg`)).toBeVisible()
}

test('une sauvegarde exportée se restaure sur un téléphone vide', async ({ page }) => {
  await page.goto('./')
  await weigh(page, '70,5')
  await button(page, 'Profil').click()
  const download = page.waitForEvent('download')
  await button(page, 'Sauvegarder mes données').click()
  const file = await download
  expect(file.suggestedFilename()).toMatch(/^fitcoach-sauvegarde-\d{4}-\d{2}-\d{2}\.json$/)
  const content = await readFile(await file.path())
  await expect(page.getByText(/^Dernière sauvegarde :/)).toBeVisible()

  // Base vidée, comme après une réinstallation.
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const open = indexedDB.open('fitcoach')
        open.onsuccess = () => {
          const tx = open.result.transaction('measures', 'readwrite')
          tx.objectStore('measures').clear()
          tx.oncomplete = () => resolve()
        }
      }),
  )
  await page.reload()
  await page.locator('input[type=file]').setInputFiles({ name: 'sauvegarde.json', mimeType: 'application/json', buffer: content })
  await expect(page.getByText(/1 mesure/)).toBeVisible()
  await button(page, 'Remplacer').click()
  await expect(page.getByText('Sauvegarde restaurée.')).toBeVisible()
  await button(page, 'Progression').click()
  await button(page, 'Corps').click()
  await expect(page.getByText('Poids : 70,5 kg')).toBeVisible()
})

test('un fichier étranger est refusé', async ({ page }) => {
  await page.goto('./')
  await page.locator('input[type=file]').setInputFiles({ name: 'autre.json', mimeType: 'application/json', buffer: Buffer.from('{}') })
  await expect(page.getByText('Ce fichier n’est pas une sauvegarde FitCoach lisible.')).toBeVisible()
})
