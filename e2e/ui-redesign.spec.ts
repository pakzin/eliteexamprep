import { expect, test } from '@playwright/test'
import { dismissTour, loginAs, STUDENT } from './helpers'

/**
 * UI redesign smoke: neutral palette + subject cards + rebuilt
 * Today page, as seeded Sara, desktop and 390px. Screenshots go
 * to .ui-redesign/ (git-ignored scratch, not shipped).
 */

test.beforeEach(async ({ page }) => {
  await loginAs(page, STUDENT)
  await dismissTour(page)
})

test('Today renders real-data cards on desktop', async ({ page }) => {
  await page.goto('/app')
  await page.waitForLoadState('networkidle')
  await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible()
  await expect(page.getByText(/Good to see you, Sara/)).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Up next' })).toBeVisible()
  await expect(page.getByText('Reviews due', { exact: true })).toBeVisible()
  await expect(page.getByText('Assignments overdue', { exact: true })).toBeVisible()
  await expect(page.getByText('Day streak', { exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: "How you're doing" })).toBeVisible()
  await page.screenshot({ path: '.ui-redesign/today-desktop.png', fullPage: true })
})

test('Study library shows subject cards, then a per-subject view with kind chips', async ({ page }) => {
  await page.goto('/app/study')
  await page.waitForLoadState('networkidle')
  await expect(page.getByRole('heading', { name: 'Pick a subject' })).toBeVisible()
  const cards = page.getByTestId('subject-card')
  await expect(cards.first()).toBeVisible()
  expect(await cards.count()).toBeGreaterThanOrEqual(1)

  // The seeded content subject is the card carrying a quiz.
  await cards.filter({ hasText: 'quizzes' }).first().click()
  await page.waitForLoadState('networkidle')
  await expect(page.getByTestId('study-back')).toBeVisible()
  await expect(page.getByRole('group', { name: 'Filter by type' })).toBeVisible()

  // Kind chips filter the list: Quizzes shows the seeded quiz only.
  await page.getByRole('link', { name: 'Quizzes' }).click()
  await page.waitForLoadState('networkidle')
  await expect(page).toHaveURL(/kind=quiz/)
  await expect(page.getByRole('link', { name: /Algebra check/ })).toBeVisible()
  await page.screenshot({ path: '.ui-redesign/study-desktop.png', fullPage: true })
})

test('Today and Study library fit 390px with no horizontal overflow', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const page = await context.newPage()
  await loginAs(page, STUDENT)
  await dismissTour(page)

  await page.goto('/app')
  await page.waitForLoadState('networkidle')
  await expect(page.getByText(/Good to see you, Sara/)).toBeVisible()
  const todayOverflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(todayOverflow).toBeLessThanOrEqual(1)
  await page.screenshot({ path: '.ui-redesign/today-mobile.png', fullPage: true })

  await page.goto('/app/study')
  await page.waitForLoadState('networkidle')
  await expect(page.getByTestId('subject-card').first()).toBeVisible()
  const studyOverflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(studyOverflow).toBeLessThanOrEqual(1)
  await page.screenshot({ path: '.ui-redesign/study-mobile.png', fullPage: true })
  await context.close()
})
