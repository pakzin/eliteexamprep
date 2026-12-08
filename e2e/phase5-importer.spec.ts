import { expect, request as playwrightRequest, test } from '@playwright/test'
import { API_HEADERS, loginAs } from './helpers'

const SLUG = 'phase5-e2e-import-1'
const CSV =
  'slug,topicSlug,text,answerType,correctAnswer,marks,difficulty,commandWord,skills,estimatedMinutes,hints,workedSolution,options\n' +
  `${SLUG},algebra,"What is 2 + 3?",numeric,5,1,easy,find,,1,"Add the numbers.","2 + 3 = 5.",\n` +
  'phase5-e2e-import-bad,not-a-topic,"Bad question?",numeric,5,1,easy,,,,,\n'

test.describe.serial('Phase 5 question importer click-through', () => {
  test('superAdmin: template download → preview with error → confirm → upsert re-run, then clean up', async ({
    page,
  }) => {
    test.setTimeout(180_000)
    const adminCtx = await playwrightRequest.newContext({ baseURL: 'http://localhost:3000' })
    const loginRes = await adminCtx.post('/api/users/login', {
      data: { email: 'admin@local.test', password: 'Admin1234!' },
    })
    expect(loginRes.ok()).toBeTruthy()

    const deleteThrowaway = async () => {
      const found = await adminCtx.get(`/api/questions?where[slug][equals]=${SLUG}&limit=1&depth=0`, {
        headers: API_HEADERS,
      })
      const doc = (await found.json()).docs?.[0]
      if (doc) await adminCtx.delete(`/api/questions/${doc.id}`, { headers: API_HEADERS })
    }
    // Start clean in case a previous interrupted run left the row behind.
    await deleteThrowaway()

    try {
      await loginAs(page, 'admin@local.test', 'Admin1234!')
      await page.goto('/admin/import')
      await expect(page.getByRole('heading', { name: 'Import questions' })).toBeVisible({ timeout: 60_000 })

      // 1. Download the CSV template and check its header + example row.
      const downloadPromise = page.waitForEvent('download', { timeout: 30_000 })
      await page.getByRole('link', { name: 'Download the CSV template' }).click()
      const download = await downloadPromise
      expect(download.suggestedFilename()).toMatch(/\.csv$/)
      const templatePath = await download.path()
      expect(templatePath).toBeTruthy()
      const fs = await import('node:fs/promises')
      const template = await fs.readFile(templatePath!, 'utf8')
      expect(template).toContain('slug,topicSlug,text,answerType,correctAnswer,marks,difficulty')
      expect(template).toContain('example-question')

      // 2. Upload 1 valid + 1 invalid row; preview must surface the error.
      await page.locator('input[type="file"]').setInputFiles({
        name: 'phase5-import.csv',
        mimeType: 'text/csv',
        buffer: Buffer.from(CSV, 'utf8'),
      })
      await page.getByRole('button', { name: 'Preview', exact: true }).click()
      await expect(page.getByText('2 rows: 1 valid, 1 with errors.')).toBeVisible({ timeout: 60_000 })
      await expect(page.getByRole('cell', { name: SLUG })).toBeVisible()
      await expect(page.getByText(/Unknown topicSlug/)).toBeVisible()

      // 3. Confirm: 1 created, 0 updated, 1 skipped.
      await page.getByRole('button', { name: 'Confirm import' }).click()
      await expect(page.getByText('Import complete: 1 created, 0 updated, 1 skipped.')).toBeVisible({
        timeout: 60_000,
      })

      // 4. Re-run proves upsert by slug: the same row is updated, not created.
      await page.getByRole('button', { name: 'Preview', exact: true }).click()
      await expect(page.getByText('2 rows: 1 valid, 1 with errors.')).toBeVisible({ timeout: 60_000 })
      await page.getByRole('button', { name: 'Confirm import' }).click()
      await expect(page.getByText('Import complete: 0 created, 1 updated, 1 skipped.')).toBeVisible({
        timeout: 60_000,
      })
    } finally {
      await deleteThrowaway()
      const gone = await adminCtx.get(`/api/questions?where[slug][equals]=${SLUG}&limit=1&depth=0`, {
        headers: API_HEADERS,
      })
      expect((await gone.json()).docs ?? []).toHaveLength(0)
      await adminCtx.dispose()
    }
  })
})
