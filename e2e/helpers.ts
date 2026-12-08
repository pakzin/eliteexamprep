import type { Page } from '@playwright/test'

/** Payload rejects cookie auth without a matching Origin (CSRF).
 * Playwright's API requests send none by default, so pass these. */
export const API_HEADERS = {
  Origin: 'http://localhost:3000',
  Referer: 'http://localhost:3000/portal',
}

export const DEMO_PASSWORD = 'Demo1234!'
export const ORG_ADMIN = 'manager@demo-institute.example'
export const TEACHER = 'teacher@demo-institute.example'
export const STUDENT = 'sara@demo-institute.example'
export const RIVERA = 'rivera@example.com'

/** Sign in through the UI login form; waits until the app redirects.
 * Retries the submit: in dev mode the first page compile can finish
 * after the click lands, before React hydration attaches the handler. */
export async function loginAs(page: Page, email: string, password = DEMO_PASSWORD) {
  await page.goto('/login')
  await page.waitForLoadState('networkidle')
  for (let attempt = 0; attempt < 3; attempt++) {
    await page.locator('#email').fill(email)
    await page.locator('#password').fill(password)
    await page.getByRole('button', { name: 'Sign in' }).click()
    try {
      await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 25_000 })
      return
    } catch {
      const errorText = await page.locator('[role="alert"]').textContent().catch(() => null)
      if (errorText) throw new Error(`Sign-in failed for ${email}: ${errorText}`)
      // Still on /login with no error: the click predated hydration.
    }
  }
  throw new Error(`Sign-in did not redirect for ${email}`)
}

/** Dismiss the first-sign-in welcome tour if it is showing. The tour
 * opens on every fresh browser context until skipped, and its modal
 * overlay blocks clicks on the page behind it — portal/student
 * journeys that click must call this after signing in. No-op when
 * no tour is showing (already seen, or superAdmin). */
export async function dismissTour(page: Page) {
  const skip = page.getByRole('button', { name: 'Skip tour' })
  try {
    await skip.waitFor({ state: 'visible', timeout: 5000 })
    await skip.click()
  } catch {
    // No tour showing: nothing to dismiss.
  }
}

/** Answer every question in a session runner generically: first MCQ
 * option, or "1" in each text/part input. Then Next / summary. */
export async function completeSession(page: Page, expectedQuestions: number) {
  for (let i = 0; i < expectedQuestions; i++) {
    await page.getByText(/Question \d+ of \d+/).waitFor({ timeout: 20_000 })
    // The question text is server-rendered before React hydrates; a
    // fill or submit that lands before hydration is reset by the
    // hydration re-render, so verify the value stuck and retry the
    // answer if the server rejects it (422 alert) instead.
    await page.waitForLoadState('networkidle')
    const feedback = page.getByText(/Correct — well done|Not quite/).first()
    let answered = false
    for (let attempt = 0; attempt < 3 && !answered; attempt++) {
      // Radix radio groups render buttons with roles, not native
      // inputs: pick the first option in each group by role.
      const groups = page.getByRole('radiogroup')
      if ((await groups.count()) > 0) {
        for (let g = 0; g < (await groups.count()); g++) {
          await groups.nth(g).getByRole('radio').first().click()
        }
      } else {
        const inputs = page.locator('input[type="text"], input:not([type])')
        for (let n = 0; n < (await inputs.count()); n++) {
          const input = inputs.nth(n)
          if (!(await input.isVisible())) continue
          // Hydration probe: the symbol toolbar only inserts once
          // React is attached. Click "Insert x" until the value
          // sticks, proving the input is interactive, then replace
          // the probe character with the answer.
          const insertX = page.getByRole('button', { name: 'Insert x' }).first()
          if (await insertX.isVisible().catch(() => false)) {
            for (let probe = 0; probe < 10; probe++) {
              await input.click()
              await insertX.click()
              await page.waitForTimeout(400)
              if ((await input.inputValue().catch(() => '')) !== '') break
            }
          }
          await input.fill('1')
          await page.waitForTimeout(400)
          if ((await input.inputValue().catch(() => '')) !== '1') await input.fill('1')
        }
      }
      // Wait on the marking response itself: a 422 (e.g. an answer
      // emptied by a late hydration re-render) means re-answer; a
      // 200 means feedback follows.
      const responsePromise = page.waitForResponse(
        (res) => res.url().includes('/api/app/sessions/answer'),
        { timeout: 30_000 },
      )
      await page.getByRole('button', { name: 'Submit answer' }).click()
      const response = await responsePromise
      if (response.status() === 200) {
        await feedback.waitFor({ timeout: 20_000 })
        answered = true
      }
    }
    if (!answered) throw new Error('Could not submit an answer for a session question')
    const next = page.getByRole('button', { name: 'Next question' })
    const summary = page.getByRole('link', { name: 'See your summary' })
    if (await next.isVisible()) {
      await next.click()
    } else {
      await summary.click()
      break
    }
  }
}
