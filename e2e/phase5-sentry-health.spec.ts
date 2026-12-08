import { expect, test } from '@playwright/test'
import { API_HEADERS, completeSession, dismissTour, loginAs, STUDENT } from './helpers'
import { parseSentryDsn, reportError } from '../src/lib/monitoring'

test.describe.serial('Phase 5 Sentry inert + health', () => {
  test('no Sentry DSN configured: monitoring no-ops and a full student session + forced errors make zero Sentry requests', async ({
    page,
  }) => {
    test.setTimeout(180_000)
    // The test environment has no DSN: nothing in this run can report.
    expect(process.env.SENTRY_DSN, 'SENTRY_DSN must be unset for this check').toBeFalsy()
    expect(parseSentryDsn('')).toBeNull()

    // Direct proof that the no-DSN path no-ops: reportError returns
    // false without ever calling fetch, even for a real Error.
    let fetchCalls = 0
    const reported = await reportError(new Error('phase5 probe error'), { route: 'probe' }, {
      fetchFn: (async () => {
        fetchCalls++
        return new Response('{}', { status: 200 })
      }) as typeof fetch,
    })
    expect(reported).toBe(false)
    expect(fetchCalls).toBe(0)

    // Browser-level proof: intercept every request for the whole
    // journey and record any that touch a Sentry host.
    const sentryUrls: string[] = []
    await page.route('**/*', async (route) => {
      const url = route.request().url()
      if (/sentry/i.test(url)) sentryUrls.push(url)
      await route.continue()
    })

    // Full student session through the UI.
    await loginAs(page, STUDENT)
    await dismissTour(page)
    await expect(page).toHaveURL(/\/app/)
    await page.goto('/app/practice/new')
    await page.getByRole('checkbox', { name: 'Calculus' }).click()
    await page.getByRole('radio', { name: '5 questions' }).click()
    await page.getByRole('button', { name: 'Start practice' }).click()
    await page.waitForURL(/\/app\/practice\/session\//, { timeout: 90_000 })
    await completeSession(page, 5)
    await page.waitForURL(/\/summary/, { timeout: 60_000 })
    await expect(page.getByText(/score/i).first()).toBeVisible()

    // Forced client error path: an uncaught error thrown in the page.
    await page.evaluate(() => {
      setTimeout(() => {
        throw new Error('phase5 forced client error')
      }, 0)
    })
    await page.waitForTimeout(1000)
    // Forced server error path: a malformed answer submission that
    // the marking route rejects (422) instead of marking.
    const badAnswer = await page.request.post('/api/app/sessions/answer', {
      headers: API_HEADERS,
      data: { sessionId: '00000000-0000-0000-0000-000000000000', questionId: 'x', response: '1' },
    })
    expect([400, 401, 404, 422]).toContain(badAnswer.status())
    await page.waitForTimeout(1000)

    expect(sentryUrls, `expected zero Sentry requests, saw: ${sentryUrls.join(', ')}`).toHaveLength(0)
    await page.unroute('**/*')
  })

  test('GET /api/health with the DB up returns ok + databaseMs', async ({ page }) => {
    const res = await page.request.get('/api/health', { headers: API_HEADERS })
    expect(res.ok()).toBeTruthy()
    const data = await res.json()
    expect(data.status).toBe('ok')
    expect(data.version).toBeTruthy()
    expect(typeof data.databaseMs).toBe('number')
    expect(data.databaseMs).toBeGreaterThanOrEqual(0)
    expect(data.time).toBeTruthy()
  })
})
