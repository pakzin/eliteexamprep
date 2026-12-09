import { expect, test } from '@playwright/test'

import { dismissTour, loginAs, STUDENT } from './helpers'

/**
 * Phase 6 landing journey: an anonymous visitor sees the hero, the
 * real app screenshots, the FAQ and the footer, follows Sign in,
 * signs in as Sara, and lands on Today. Screenshots must be real
 * images served from /landing/* (naturalWidth > 0), never broken
 * placeholders. No admin link may appear on the landing page.
 */
test('landing page shows real screenshots and signs Sara in to Today', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')

  await expect(page.getByRole('heading', { name: 'Elite Exam Prep' })).toBeVisible()
  await expect(
    page.getByText('IB · IGCSE · A-Level Mathematics', { exact: true }).first(),
  ).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Practice with server-side marking' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Teacher insight, at a glance' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Run by your institute' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Frequently asked questions' })).toBeVisible()
  await expect(page.getByText('How do students join?')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Privacy' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Terms' })).toBeVisible()

  // No link to the super-admin panel anywhere on the landing page.
  expect(await page.locator('a[href^="/admin"]').count()).toBe(0)

  // Every landing screenshot is a real served image (Next.js rewrites
  // <Image> src to /_next/image?url=..., so select by alt text).
  for (const alt of [
    'The student Today screen, showing what to practise next, due reviews and assigned work',
    'A practice question with an answer input, hints and a worked solution after submission',
    'The teacher class progress view, with students as rows, topics as columns and mastery shown in each cell',
    'The super admin overview, showing organisations, seats used and exam access nearing its end date',
  ]) {
    const img = page.getByAltText(alt)
    await expect(img).toBeVisible()
    await expect
      .poll(async () => img.evaluate((el) => (el as HTMLImageElement).naturalWidth))
      .toBeGreaterThan(0)
  }

  // Follow Sign in (hero link) and sign in as Sara; land on Today.
  await page.getByRole('link', { name: 'Sign in' }).first().click()
  await page.waitForURL('**/login')
  await loginAs(page, STUDENT)
  await dismissTour(page)
  await page.waitForURL('**/app')
  // Heading role (not getByText): Next's route announcer
  // (__next-route-announcer__) echoes the heading text, so a text
  // locator resolves to two elements and fails strict mode.
  await expect(page.getByRole('heading', { name: /Welcome back, Sara/ })).toBeVisible()
})
