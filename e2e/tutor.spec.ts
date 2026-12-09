import { expect, test } from '@playwright/test'
import { API_HEADERS, dismissTour, loginAs, STUDENT } from './helpers'

test.describe.serial('AI Tutor tab (seeded database, no AI key)', () => {
  test('student sees personal guidance and the honestly-off chat', async ({ page }) => {
    await loginAs(page, STUDENT)
    await dismissTour(page)

    // The Tutor main tab navigates to /app/tutor. The click can
    // land before hydration or while the dev server compiles the
    // new route, so settle first and retry the click.
    await page.goto('/app')
    await page.waitForLoadState('networkidle')
    const tutorLink = page.getByRole('link', { name: 'Tutor' }).first()
    await expect(tutorLink).toHaveAttribute('href', '/app/tutor')
    for (let attempt = 0; attempt < 3; attempt++) {
      await tutorLink.click()
      try {
        await page.waitForURL(/\/app\/tutor/, { timeout: 30_000 })
        break
      } catch {
        if (attempt === 2) throw new Error('Tutor tab did not navigate to /app/tutor')
        await page.waitForLoadState('networkidle')
      }
    }

    await expect(page.getByRole('heading', { name: /Your tutor/ })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'What to do next' })).toBeVisible()
    // Guidance is grounded in seeded data: at least one action link renders.
    const guidance = page.locator('section[aria-label="What to do next"]')
    await expect(guidance.getByRole('link').first()).toBeVisible()

    // No AI key in the sandbox: the chat says so plainly and invents nothing.
    await expect(page.getByText(/The AI tutor is not switched on for your institute yet/)).toBeVisible()

    // The chat route itself returns the not-configured response.
    const res = await page.request.post('/api/app/tutor/chat', {
      headers: API_HEADERS,
      data: { message: 'What should I study next?', context: { kind: 'general' } },
    })
    expect(res.status()).toBe(503)
    const data = await res.json()
    expect(data.configured).toBe(false)
    expect(String(data.error)).toContain('not switched on')
  })
})
