import { expect, test } from '@playwright/test'

test('une fiche renvoie vers une vidéo, et un boss passé a son bilan de bloc', async ({ page }) => {
  await page.goto('./')
  await page.getByRole('button', { name: 'Programme' }).click()
  await page.getByRole('button', { name: /exercices/i }).click()
  await page.getByRole('button', { name: /^Presse à cuisses/ }).click()
  await expect(page.getByRole('link', { name: 'Voir en vidéo' })).toHaveAttribute('href', /youtube\.com\/results\?search_query=Presse/)

  await page.goto('./')
  await page.getByRole('button', { name: 'Progression' }).click()
  await page.evaluate(async () => {
    const open = await new Promise<IDBDatabase>((resolve) => {
      const request = indexedDB.open('fitcoach')
      request.onsuccess = () => resolve(request.result)
    })
    const tx = open.transaction('sessions', 'readwrite')
    for (const [daysAgo, weightKg, boss] of [[20, 40, false], [1, 50, true]] as const) {
      const at = Date.now() - daysAgo * 86_400_000
      tx.objectStore('sessions').add({
        date: new Date(at).toISOString().slice(0, 10), name: 'Corps entier A', templateKey: '', express: false, boss, startedAt: at, endedAt: at + 1,
        exercises: [{ exerciseId: 'presse-cuisses', slot: 'cuisses', sets: 1, range: [10, 15], restSeconds: 90, done: [{ weightKg, reps: 12, at }] }],
      })
    }
    await new Promise((resolve) => (tx.oncomplete = resolve))
    open.close()
  })
  await page.reload()
  await page.getByRole('button', { name: 'Progression' }).click()
  await page.getByRole('button', { name: /^Bilan du bloc 1/ }).click()
  await expect(page.getByText('Presse à cuisses : 40 kg → 50 kg')).toBeVisible()
  await expect(page.getByText(/Pas encore assez de recul pour doser tes séries/)).toBeVisible()
  await expect(page.getByText(/2 séances en \d+ semaines?, pour \d+ par semaine prévues/)).toBeVisible()
  await page.getByRole('button', { name: 'Continuer' }).click()
  await expect(page.getByRole('heading', { name: 'Progression' })).toBeVisible()
})
