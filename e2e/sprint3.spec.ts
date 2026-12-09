import { expect, request as playwrightRequest, test } from '@playwright/test'
import { API_HEADERS, DEMO_PASSWORD, dismissTour, loginAs, ORG_ADMIN, STUDENT } from './helpers'

/**
 * Sprint 3 reliability proofs, run live against the seeded database.
 * Each test stages the condition it proves; cleanup restores the
 * seed state (probe rows deleted, test student suspended so the
 * Demo Institute's 10 seats stay free for the next run).
 */
test.describe.serial('Sprint 3 reliability proofs (seeded database)', () => {
  // Cold dev-server compiles on this box are slow (the login form
  // can take over a minute to hydrate on first load); the default
  // 90s budget is too tight for the UI journeys here.
  test.describe.configure({ timeout: 180_000 })

  /** Settle the dev server on the login page before signing in, so the first loginAs click lands after hydration. */
  async function warmLogin(page: Parameters<typeof loginAs>[0]) {
    await page.goto('/login')
    await page.waitForLoadState('networkidle')
    await page.waitForTimeout(3000)
  }

  test('weekly digest route: 401 without the secret; a healthy run records zero failures', async () => {
    const ctx = await playwrightRequest.newContext({ baseURL: 'http://localhost:3000' })
    const noAuth = await ctx.get('/api/cron/weekly-digest')
    expect(noAuth.status()).toBe(401)

    const res = await ctx.get('/api/cron/weekly-digest', {
      headers: { Authorization: 'Bearer e2e-test-cron-secret' },
    })
    expect(res.ok()).toBeTruthy()
    const data = await res.json()
    // The failure path itself is unit-proven (tests/digest-run.test.ts:
    // a throwing org is recorded as digestsFailed and the run
    // continues). Live, the healthy seed run must report no failures
    // and account for every org exactly once.
    expect(data.digestsFailed).toBe(0)
    expect(data.orgs.length).toBeGreaterThanOrEqual(2)
    expect(data.digestsSent + data.digestsSkippedNoEmail).toBe(data.orgs.length)
    await ctx.dispose()
  })

  test('library page: a topic filter outside the grant scope cannot widen results', async ({ page }) => {
    const marker = `zqx-${Date.now()}`
    const adminCtx = await playwrightRequest.newContext({ baseURL: 'http://localhost:3000' })
    const loginRes = await adminCtx.post('/api/users/login', {
      data: { email: 'admin@local.test', password: 'Admin1234!' },
    })
    expect(loginRes.ok()).toBeTruthy()

    // Stage an ungranted subject/topic/question: a subject with no
    // exam-access grant for any org, so no student may see it.
    const quals = await adminCtx.get('/api/qualifications?limit=1', { headers: API_HEADERS })
    const qualId = (await quals.json()).docs[0].id
    const boards = await adminCtx.get('/api/boards?limit=1', { headers: API_HEADERS })
    const boardId = (await boards.json()).docs[0].id
    const subjectRes = await adminCtx.post('/api/subjects', {
      headers: API_HEADERS,
      data: { name: `Ungranted Probe ${marker}`, slug: `ungranted-probe-${marker}`, qualification: qualId, board: boardId },
    })
    expect(subjectRes.ok()).toBeTruthy()
    const subjectId = (await subjectRes.json()).doc.id
    const topicRes = await adminCtx.post('/api/topics', {
      headers: API_HEADERS,
      data: { name: `Ungranted Topic ${marker}`, slug: `ungranted-topic-${marker}`, subject: subjectId, syllabusWeight: 1 },
    })
    expect(topicRes.ok()).toBeTruthy()
    const topicId = (await topicRes.json()).doc.id
    const probeText = `Ungranted probe question ${marker}: find the hidden value`
    const questionRes = await adminCtx.post('/api/questions', {
      headers: API_HEADERS,
      data: {
        slug: `ungranted-probe-${marker}`,
        topic: topicId,
        text: probeText,
        answerType: 'numeric',
        correctAnswer: '42',
        marks: 1,
        difficulty: 'easy',
      },
    })
    expect(questionRes.ok()).toBeTruthy()
    const questionId = (await questionRes.json()).doc.id

    try {
      await warmLogin(page)
      await loginAs(page, STUDENT)
      await dismissTour(page)
      // Hand-crafted URL: the ungranted topic as the filter.
      await page.goto(`/app/library?topic=${topicId}`)
      await expect(page.getByRole('heading', { name: 'Resource library' })).toBeVisible()
      await expect(page.getByText(probeText)).toHaveCount(0)
      // The topic dropdown offers granted topics only: the ungranted
      // topic must not even be listed as an option.
      await expect(page.locator('#library-topic option', { hasText: 'Ungranted Topic' })).toHaveCount(0)
      // And the unfiltered library must not show it either.
      await page.goto('/app/library')
      await expect(page.getByRole('heading', { name: 'Resource library' })).toBeVisible()
      await expect(page.getByText(probeText)).toHaveCount(0)
      // Granted content still renders: the library is scoped, not empty.
      await expect(page.getByText(/questions? · page 1 of/)).toBeVisible()
    } finally {
      await adminCtx.delete(`/api/questions/${questionId}`, { headers: API_HEADERS })
      await adminCtx.delete(`/api/topics/${topicId}`, { headers: API_HEADERS })
      await adminCtx.delete(`/api/subjects/${subjectId}`, { headers: API_HEADERS })
      await adminCtx.dispose()
    }
  })

  test('login lock releases after the configured window', async ({ page }) => {
    // Fresh student via the invite flow (seat freed afterwards).
    const newEmail = `e2e-lock-${Date.now()}@example.com`
    await warmLogin(page)
    await loginAs(page, ORG_ADMIN)
    const inviteRes = await page.request.post('/api/app/invites', {
      headers: API_HEADERS,
      data: { email: newEmail, role: 'student' },
    })
    expect(inviteRes.ok()).toBeTruthy()
    const inviteData = await inviteRes.json()
    const acceptUrl: string | undefined = inviteData.acceptUrl ?? inviteData.invites?.[0]?.acceptUrl
    expect(acceptUrl, 'dev accept link returned').toBeTruthy()
    await page.goto(acceptUrl!)
    await page.locator('#name').fill('E2E Lock Student')
    await page.locator('#password').fill(DEMO_PASSWORD)
    await page.getByRole('button', { name: 'Accept invite and set password' }).click()
    await page.waitForURL(/\/login/, { timeout: 20_000 })

    // Five failed logins via the API (Payload maxLoginAttempts: 5;
    // the Playwright dev server pins the lock to 3s via
    // LOGIN_LOCK_MS — the lockUntil mechanism is identical).
    const apiCtx = await playwrightRequest.newContext({ baseURL: 'http://localhost:3000' })
    for (let i = 0; i < 5; i++) {
      const bad = await apiCtx.post('/api/users/login', {
        headers: { Origin: 'http://localhost:3000' },
        data: { email: newEmail, password: 'wrong-password' },
      })
      expect(bad.ok()).toBe(false)
    }
    // Still locked: even the correct password fails inside the window.
    const locked = await apiCtx.post('/api/users/login', {
      headers: { Origin: 'http://localhost:3000' },
      data: { email: newEmail, password: DEMO_PASSWORD },
    })
    expect(locked.ok()).toBe(false)

    // Wait out the lock, then the correct password works again.
    await page.waitForTimeout(5000)
    const unlocked = await apiCtx.post('/api/users/login', {
      headers: { Origin: 'http://localhost:3000' },
      data: { email: newEmail, password: DEMO_PASSWORD },
    })
    expect(unlocked.ok()).toBeTruthy()
    await apiCtx.dispose()

    // Clean up: suspend the test student so the org's 10 seats are
    // free for the next run.
    const adminCtx = await playwrightRequest.newContext({ baseURL: 'http://localhost:3000' })
    const loginRes = await adminCtx.post('/api/users/login', {
      data: { email: 'admin@local.test', password: 'Admin1234!' },
    })
    expect(loginRes.ok()).toBeTruthy()
    const found = await adminCtx.get(`/api/users?where[email][equals]=${encodeURIComponent(newEmail)}&limit=1`, { headers: API_HEADERS })
    const doc = (await found.json()).docs?.[0]
    if (doc) {
      await adminCtx.patch(`/api/users/${doc.id}`, { headers: API_HEADERS, data: { status: 'suspended' } })
    }
    await adminCtx.dispose()
  })
})
