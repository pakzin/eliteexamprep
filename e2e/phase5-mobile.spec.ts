import { expect, request as playwrightRequest, test } from '@playwright/test'
import { API_HEADERS, completeSession, dismissTour, loginAs, STUDENT, TEACHER } from './helpers'

test.use({ viewport: { width: 375, height: 667 } })

/** No horizontal page overflow: the document must fit the 375px viewport. */
async function assertNoHorizontalOverflow(page: Parameters<typeof loginAs>[0], label: string) {
  const widths = await page.evaluate(() => ({
    doc: document.documentElement.scrollWidth,
    inner: window.innerWidth,
  }))
  expect(widths.doc, `${label}: document scrollWidth (${widths.doc}) exceeds viewport (${widths.inner})`).toBeLessThanOrEqual(
    widths.inner,
  )
}

test.describe.serial('Phase 5 mobile 375px', () => {
  test('student loop at 375px: Today → practice session → summary → Mistakes, no horizontal overflow', async ({
    page,
  }) => {
    test.setTimeout(180_000)
    // Seeded student Sara: no new account is created, so no seats are consumed.
    await loginAs(page, STUDENT)
    await dismissTour(page)
    await expect(page).toHaveURL(/\/app/)
    await page.waitForLoadState('networkidle')
    await assertNoHorizontalOverflow(page, 'Today')

    await page.goto('/app/practice/new')
    await page.waitForLoadState('networkidle')
    await expect(page.getByRole('heading', { name: 'Practice' }).first()).toBeVisible()
    await assertNoHorizontalOverflow(page, 'practice setup')
    await page.getByRole('checkbox', { name: 'Calculus' }).click()
    await page.getByRole('radio', { name: '5 questions' }).click()
    await page.getByRole('button', { name: 'Start practice' }).click()
    await page.waitForURL(/\/app\/practice\/session\//, { timeout: 90_000 })
    await page.waitForLoadState('networkidle')
    await assertNoHorizontalOverflow(page, 'question screen')
    await completeSession(page, 5)
    await page.waitForURL(/\/summary/, { timeout: 60_000 })
    await page.waitForLoadState('networkidle')
    await expect(page.getByText(/score/i).first()).toBeVisible()
    await assertNoHorizontalOverflow(page, 'summary')

    await page.goto('/app/mistakes')
    await page.waitForLoadState('networkidle')
    await expect(page.getByRole('heading', { name: 'Mistake log' })).toBeVisible()
    await assertNoHorizontalOverflow(page, 'mistakes')
  })

  test('teacher heatmap at 375px: table scrolls inside its wrapper, cell Sheet opens', async ({
    page,
  }) => {
    test.setTimeout(180_000)
    // Resolve the Demo Institute class id as the super admin (setup only).
    const adminCtx = await playwrightRequest.newContext({ baseURL: 'http://localhost:3000' })
    const loginRes = await adminCtx.post('/api/users/login', {
      data: { email: 'admin@local.test', password: 'Admin1234!' },
    })
    expect(loginRes.ok()).toBeTruthy()
    const orgRes = await adminCtx.get('/api/organizations?where[slug][equals]=demo-institute&limit=1&depth=0', {
      headers: API_HEADERS,
    })
    const orgId = (await orgRes.json()).docs?.[0]?.id
    expect(orgId).toBeTruthy()
    const classesRes = await adminCtx.get(`/api/classes?where[organization][equals]=${orgId}&limit=1&depth=0`, {
      headers: API_HEADERS,
    })
    const classId = (await classesRes.json()).docs?.[0]?.id
    expect(classId).toBeTruthy()
    await adminCtx.dispose()

    await loginAs(page, TEACHER)
    await dismissTour(page)
    // Warm the class page compile, then load it for real.
    await page.request.get(`/portal/classes/${classId}`, { headers: API_HEADERS })
    await page.goto(`/portal/classes/${classId}`)
    await page.waitForLoadState('networkidle')
    await expect(page.getByRole('tab', { name: 'Heatmap' })).toBeVisible()
    await expect(page.getByText('Sara', { exact: false }).first()).toBeVisible()

    const scroll = await page.evaluate(() => {
      const table = document.querySelector('table')
      const wrapper = table?.parentElement ?? null
      return {
        doc: document.documentElement.scrollWidth,
        inner: window.innerWidth,
        wrapperScroll: wrapper?.scrollWidth ?? 0,
        wrapperClient: wrapper?.clientWidth ?? 0,
      }
    })
    expect(scroll.doc, `page scrollWidth (${scroll.doc}) exceeds viewport (${scroll.inner})`).toBeLessThanOrEqual(scroll.inner)
    // The table is wider than the viewport (min-width 720px) and must
    // scroll inside its wrapper instead of widening the page.
    expect(scroll.wrapperScroll).toBeGreaterThan(scroll.wrapperClient)
    expect(scroll.wrapperClient).toBeLessThanOrEqual(scroll.inner)

    const cell = page.getByRole('button', { name: /View attempts/ }).first()
    await expect(cell).toBeVisible()
    await cell.click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    await expect(dialog.getByText(/attempts on this topic, most recent first/)).toBeVisible()
    await assertNoHorizontalOverflow(page, 'heatmap with Sheet open')
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
  })
})
