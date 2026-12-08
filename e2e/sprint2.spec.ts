import { expect, request as playwrightRequest, test } from '@playwright/test'
import {
  API_HEADERS,
  dismissTour,
  loginAs,
  ORG_ADMIN,
  RIVERA,
  STUDENT,
  TEACHER,
} from './helpers'

const SUPERADMIN = 'admin@local.test'
const SUPERADMIN_PASSWORD = 'Admin1234!'
const IMPORT_SLUG = 'sprint2-e2e-import-1'

test.describe.serial('Sprint 2 journeys (seeded database)', () => {
  test('teacher: class list name links to its class page with the heatmap', async ({ page }) => {
    await loginAs(page, TEACHER)
    await dismissTour(page)
    await page.goto('/portal/classes')
    await expect(page.getByRole('heading', { name: 'Classes', level: 1 })).toBeVisible()
    const link = page.locator('a[href^="/portal/classes/"]').first()
    await expect(link).toBeVisible()
    const href = await link.getAttribute('href')
    expect(href, 'class link href').toBeTruthy()
    await link.click()
    await expect(page).toHaveURL(new RegExp(`${href!.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`))
    await expect(page.getByRole('tab', { name: 'Heatmap' })).toBeVisible()
  })

  test('tour dismissal persists server-side across reload and a fresh login', async ({ browser }) => {
    const ctxA = await browser.newContext({ baseURL: 'http://localhost:3000' })
    const pageA = await ctxA.newPage()
    try {
      await loginAs(pageA, ORG_ADMIN)
      await dismissTour(pageA)
      const prefsRes = await pageA.request.get('/api/app/preferences', { headers: API_HEADERS })
      expect(prefsRes.ok()).toBeTruthy()
      const initial = await prefsRes.json()
      await pageA.request.patch('/api/app/preferences', {
        headers: API_HEADERS,
        data: { tourSeen: false },
      })
      try {
        await pageA.goto('/portal')
        await expect(pageA.getByText('Welcome to Elite Exam Prep')).toBeVisible({ timeout: 30_000 })
        await pageA.getByRole('button', { name: 'Skip tour' }).click()
        await pageA.reload()
        await pageA.waitForLoadState('networkidle')
        await pageA.waitForTimeout(1500)
        await expect(pageA.getByText('Welcome to Elite Exam Prep')).toHaveCount(0)
        // A fresh browser context (no localStorage) must still see it dismissed.
        const ctxB = await browser.newContext({ baseURL: 'http://localhost:3000' })
        const pageB = await ctxB.newPage()
        try {
          await loginAs(pageB, ORG_ADMIN)
          await pageB.waitForLoadState('networkidle')
          await pageB.waitForTimeout(2000)
          await expect(pageB.getByText('Welcome to Elite Exam Prep')).toHaveCount(0)
        } finally {
          await ctxB.close()
        }
      } finally {
        await pageA.request.patch('/api/app/preferences', {
          headers: API_HEADERS,
          data: { tourSeen: initial.tourSeen },
        })
      }
    } finally {
      await ctxA.close()
    }
  })

  test('onboarding checklist dismissal persists server-side across reload and a fresh login', async ({
    browser,
  }) => {
    const ctxA = await browser.newContext({ baseURL: 'http://localhost:3000' })
    const pageA = await ctxA.newPage()
    try {
      await loginAs(pageA, RIVERA)
      await dismissTour(pageA)
      await pageA.request.patch('/api/app/preferences', {
        headers: API_HEADERS,
        data: { onboardingDismissed: false },
      })
      try {
        await pageA.goto('/portal/settings')
        await expect(pageA.getByText('Get set up', { exact: true })).toBeVisible({
          timeout: 30_000,
        })
        await pageA.getByRole('button', { name: 'Dismiss setup checklist' }).click()
        await pageA.reload()
        await pageA.waitForLoadState('networkidle')
        await pageA.waitForTimeout(1500)
        await expect(pageA.getByText('Get set up', { exact: true })).toHaveCount(0)
        const ctxB = await browser.newContext({ baseURL: 'http://localhost:3000' })
        const pageB = await ctxB.newPage()
        try {
          await loginAs(pageB, RIVERA)
          await dismissTour(pageB)
          await pageB.goto('/portal/settings')
          await pageB.waitForLoadState('networkidle')
          await pageB.waitForTimeout(1500)
          await expect(pageB.getByText('Get set up', { exact: true })).toHaveCount(0)
        } finally {
          await ctxB.close()
        }
      } finally {
        await pageA.request.patch('/api/app/preferences', {
          headers: API_HEADERS,
          data: { onboardingDismissed: false },
        })
      }
    } finally {
      await ctxA.close()
    }
  })

  test('maths toolbar: one Tab stop, arrow-key navigation, Escape returns focus', async ({ page }) => {
    test.setTimeout(180_000)
    await loginAs(page, STUDENT)
    await dismissTour(page)
    await page.goto('/app/practice/new')
    await page.getByRole('checkbox', { name: 'Calculus' }).click()
    await page.getByRole('radio', { name: '5 questions' }).click()
    await page.getByRole('button', { name: 'Start practice' }).click()
    await page.waitForURL(/\/app\/practice\/session\//, { timeout: 90_000 })

    // Scan questions until one with a text answer + symbol toolbar appears,
    // answering the others generically (first MCQ option, or "1").
    let toolbarFound = false
    for (let q = 0; q < 5 && !toolbarFound; q++) {
      await page.getByText(/Question \d+ of \d+/).waitFor({ timeout: 20_000 })
      await page.waitForLoadState('networkidle')
      if ((await page.locator('[aria-label="Maths symbols"] button').count()) > 0) {
        toolbarFound = true
        break
      }
      const groups = page.getByRole('radiogroup')
      if ((await groups.count()) > 0) {
        for (let g = 0; g < (await groups.count()); g++) {
          await groups.nth(g).getByRole('radio').first().click()
        }
      } else {
        const input = page.locator('input[type="text"], input:not([type])').first()
        if (await input.isVisible()) await input.fill('1')
      }
      const responsePromise = page.waitForResponse(
        (res) => res.url().includes('/api/app/sessions/answer'),
        { timeout: 30_000 },
      )
      await page.getByRole('button', { name: 'Submit answer' }).click()
      await responsePromise
      const next = page.getByRole('button', { name: 'Next question' })
      if (await next.isVisible()) {
        await next.click()
      } else {
        break
      }
    }
    expect(toolbarFound, 'a text-answer question with a symbol toolbar appeared').toBeTruthy()

    const toolbar = page.locator('[aria-label="Maths symbols"]')
    await expect(toolbar.locator('button')).toHaveCount(18)
    const tabbable = await page.evaluate(
      () =>
        [...document.querySelectorAll('[aria-label="Maths symbols"] button')].filter(
          (b) => (b as HTMLElement).tabIndex === 0,
        ).length,
    )
    expect(tabbable, 'exactly one toolbar Tab stop').toBe(1)

    const input = page.locator('input[type="text"], input:not([type])').first()
    await input.click()
    await page.keyboard.press('Tab')
    await expect(toolbar.locator('button:focus')).toHaveAttribute('aria-label', 'Insert x')
    // A second Tab leaves the toolbar (one stop), not another symbol.
    await page.keyboard.press('Tab')
    const afterTab = await page.evaluate(() => document.activeElement?.getAttribute('aria-label'))
    expect(afterTab ?? '').not.toMatch(/^Insert /)
    // Arrow keys move within the toolbar; Escape returns focus to the input.
    await input.click()
    await page.keyboard.press('Tab')
    await page.keyboard.press('ArrowRight')
    await expect(toolbar.locator('button:focus')).toHaveAttribute('aria-label', 'Insert y')
    await page.keyboard.press('ArrowLeft')
    await expect(toolbar.locator('button:focus')).toHaveAttribute('aria-label', 'Insert x')
    await page.keyboard.press('Escape')
    await expect(input).toBeFocused()
  })

  test('importer preview shows commandWord, skills and estimatedMinutes, and they survive import', async ({
    page,
  }) => {
    test.setTimeout(180_000)
    const adminCtx = await playwrightRequest.newContext({ baseURL: 'http://localhost:3000' })
    const loginRes = await adminCtx.post('/api/users/login', {
      data: { email: SUPERADMIN, password: SUPERADMIN_PASSWORD },
    })
    expect(loginRes.ok()).toBeTruthy()
    const deleteThrowaway = async () => {
      const found = await adminCtx.get(`/api/questions?where[slug][equals]=${IMPORT_SLUG}&limit=1&depth=0`, {
        headers: API_HEADERS,
      })
      const doc = (await found.json()).docs?.[0]
      if (doc) await adminCtx.delete(`/api/questions/${doc.id}`, { headers: API_HEADERS })
    }
    await deleteThrowaway()
    try {
      await loginAs(page, SUPERADMIN, SUPERADMIN_PASSWORD)
      await page.goto('/admin/import')
      await expect(page.getByRole('heading', { name: 'Import questions' })).toBeVisible({
        timeout: 60_000,
      })
      const csv =
        'slug,topicSlug,text,answerType,correctAnswer,marks,difficulty,commandWord,skills,estimatedMinutes,hints,workedSolution,options\n' +
        `${IMPORT_SLUG},algebra,"What is 3 + 4?",numeric,7,1,easy,calculate,"algebra;addition",3,"Add them.","3 + 4 = 7.",\n`
      await page.locator('input[type="file"]').setInputFiles({
        name: 'sprint2-import.csv',
        mimeType: 'text/csv',
        buffer: Buffer.from(csv, 'utf8'),
      })
      await page.getByRole('button', { name: 'Preview', exact: true }).click()
      await expect(page.getByText('1 rows: 1 valid, 0 with errors.')).toBeVisible({ timeout: 60_000 })
      await expect(page.getByRole('columnheader', { name: 'Command word' })).toBeVisible()
      await expect(page.getByRole('columnheader', { name: 'Skills' })).toBeVisible()
      await expect(page.getByRole('columnheader', { name: 'Est. minutes' })).toBeVisible()
      await expect(page.getByRole('cell', { name: 'calculate' })).toBeVisible()
      await expect(page.getByRole('cell', { name: 'algebra, addition' })).toBeVisible()
      await expect(page.getByRole('cell', { name: '3 min' })).toBeVisible()
      await page.getByRole('button', { name: 'Confirm import' }).click()
      await expect(page.getByText('Import complete: 1 created, 0 updated, 0 skipped.')).toBeVisible({
        timeout: 60_000,
      })
      const created = await adminCtx.get(
        `/api/questions?where[slug][equals]=${IMPORT_SLUG}&limit=1&depth=0`,
        { headers: API_HEADERS },
      )
      const doc = (await created.json()).docs?.[0]
      expect(doc?.commandWord).toBe('calculate')
      // Payload returns the skills array rows as { id, skill } objects.
      expect((doc?.skills ?? []).map((s: { skill?: string }) => s.skill)).toEqual([
        'algebra',
        'addition',
      ])
      expect(doc?.estimatedMinutes).toBe(3)
    } finally {
      await deleteThrowaway()
      await adminCtx.dispose()
    }
  })

  test('create-organization wizard inputs follow the dark admin theme', async ({ browser }) => {
    const ctx = await browser.newContext({
      baseURL: 'http://localhost:3000',
      colorScheme: 'dark',
    })
    const page = await ctx.newPage()
    try {
      await ctx.addCookies([
        { name: 'payload-theme', value: 'dark', domain: 'localhost', path: '/' },
      ])
      await loginAs(page, SUPERADMIN, SUPERADMIN_PASSWORD)
      await page.goto('/admin/create-organization')
      await expect(page.locator('#org-name')).toBeVisible({ timeout: 60_000 })
      const bg = await page
        .locator('#org-name')
        .evaluate((el) => getComputedStyle(el).backgroundColor)
      expect(bg, 'wizard input background in dark mode').not.toBe('rgb(255, 255, 255)')
    } finally {
      await ctx.close()
    }
  })
})
