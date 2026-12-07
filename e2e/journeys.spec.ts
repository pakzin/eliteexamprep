import { expect, request as playwrightRequest, test } from '@playwright/test'
import { API_HEADERS, completeSession, DEMO_PASSWORD, loginAs, ORG_ADMIN, STUDENT, TEACHER } from './helpers'

test.describe.serial('Elite Exam Prep journeys (seeded database)', () => {
  test('orgAdmin invites a student, the student accepts, sets a password and completes a 5-question session', async ({
    page,
  }) => {
    const newEmail = `e2e-student-${Date.now()}@example.com`
    await loginAs(page, ORG_ADMIN)
    await page.goto('/portal/students')
    await expect(page.getByRole('heading', { name: /students/i }).first()).toBeVisible()

    // Create the invite through the API with the orgAdmin's cookies;
    // in dev (no Brevo) the response carries the accept link.
    const inviteRes = await page.request.post('/api/app/invites', {
      headers: API_HEADERS,
      data: { email: newEmail, role: 'student' },
    })
    expect(inviteRes.ok()).toBeTruthy()
    const inviteData = await inviteRes.json()
    const acceptUrl: string | undefined = inviteData.acceptUrl ?? inviteData.invites?.[0]?.acceptUrl
    expect(acceptUrl, 'dev accept link returned').toBeTruthy()

    // Accept the invite in the browser and set a password.
    await page.goto(acceptUrl!)
    await page.locator('#name').fill('E2E Student')
    await page.locator('#password').fill(DEMO_PASSWORD)
    await page.getByRole('button', { name: 'Accept invite and set password' }).click()
    await page.waitForURL(/\/login/, { timeout: 20_000 })

    // Sign in as the new student and start a 5-question session.
    await loginAs(page, newEmail)
    await expect(page).toHaveURL(/\/app/)
    await page.goto('/app/practice/new')
    const topicCheckbox = page.locator('input[type="checkbox"]').first()
    await topicCheckbox.check()
    await page.locator('input[name="length"][value="5"]').check()
    await page.getByRole('button', { name: 'Start practice' }).click()
    await page.waitForURL(/\/app\/practice\/session\//, { timeout: 20_000 })
    await completeSession(page, 5)
    await page.waitForURL(/\/summary/, { timeout: 60_000 })
    await expect(page.getByText(/score/i).first()).toBeVisible()

    // Clean up: suspend the test student so the org's 10 seats are
    // free for the next run (seat counting counts active students).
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
  })

  test('teacher opens class progress heatmap and exports CSV', async ({ page }) => {
    await loginAs(page, TEACHER)
    await page.goto('/portal/progress')
    await expect(page.getByRole('heading', { name: 'Class progress' })).toBeVisible()
    // Heatmap: a student row and topic columns.
    await expect(page.getByText('Sara', { exact: false }).first()).toBeVisible()
    const downloadPromise = page.waitForEvent('download', { timeout: 20_000 })
    await page.getByRole('link', { name: 'Export CSV' }).click()
    const download = await downloadPromise
    expect(download.suggestedFilename()).toMatch(/\.csv$/)
    const path = await download.path()
    expect(path).toBeTruthy()
    const fs = await import('node:fs/promises')
    const csv = await fs.readFile(path!, 'utf8')
    expect(csv).toContain('Sara')
  })

  test('student cannot open /portal or /admin, and cannot read another org via the API', async ({ page }) => {
    await loginAs(page, STUDENT)
    await page.goto('/portal')
    await expect(page).toHaveURL(/\/app/)
    await expect(page.getByRole('heading', { name: 'Class progress' })).toHaveCount(0)

    await page.goto('/admin')
    await page.waitForLoadState('networkidle')
    // Payload admin must not show the admin dashboard to a student.
    await expect(page.getByText('Collections')).toHaveCount(0)

    // Org B (Rivera's independent org) must not be readable by an
    // org A student through the Payload REST API.
    const orgsRes = await page.request.get('/api/organizations?where[slug][equals]=rivera-independent-maths&limit=1', { headers: API_HEADERS })
    const orgsData = await orgsRes.json()
    expect(orgsData.docs ?? []).toHaveLength(0)
    // An unfiltered list returns only the student's own org (the
    // access rule scopes the query), never another org.
    const allRes = await page.request.get('/api/organizations?limit=10', { headers: API_HEADERS })
    const allDocs = (await allRes.json()).docs ?? []
    expect(allDocs).toHaveLength(1)
    expect(allDocs[0].slug).toBe('demo-institute')
  })

  test('superAdmin creates a grant and the org portal shows it', async ({ page }) => {
    // Authenticate as the sandbox super admin through Payload REST.
    const adminCtx = await playwrightRequest.newContext({ baseURL: 'http://localhost:3000' })
    const loginRes = await adminCtx.post('/api/users/login', {
      data: { email: 'admin@local.test', password: 'Admin1234!' },
    })
    expect(loginRes.ok()).toBeTruthy()
    const existing = await adminCtx.get('/api/examAccess?limit=1&depth=0', { headers: API_HEADERS })
    const grant = (await existing.json()).docs?.[0]
    expect(grant).toBeTruthy()
    const createRes = await adminCtx.post('/api/examAccess', {
      headers: API_HEADERS,
      data: {
        organization: grant.organization,
        qualification: grant.qualification,
        board: grant.board,
        subject: grant.subject,
        seatLimit: 99,
        startDate: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
        endDate: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
        isActive: true,
      },
    })
    expect(createRes.ok()).toBeTruthy()

    // The org portal (Rivera's org owns the copied grant when the
    // first grant belongs to her org; otherwise the demo institute
    // portal shows it) — check whichever portal the grant belongs to
    // by reading it back, then log in as that org's staff.
    const created = await createRes.json()
    // The create response returns the organization populated (depth
    // 1), so use the id from the grant we copied (depth 0, a string).
    const orgRes = await adminCtx.get(`/api/organizations/${grant.organization}`, { headers: API_HEADERS })
    const orgDoc = await orgRes.json()
    const slug = String(orgDoc.slug ?? orgDoc.doc?.slug ?? '')
    const staffEmail = slug.includes('rivera') ? 'rivera@example.com' : ORG_ADMIN
    await loginAs(page, staffEmail)
    await page.goto('/portal')
    await expect(page.getByText('99').first()).toBeVisible()
  })
})
