import { expect, request as playwrightRequest, test } from '@playwright/test'
import { API_HEADERS, completeSession, DEMO_PASSWORD, dismissTour, loginAs, ORG_ADMIN, STUDENT, TEACHER } from './helpers'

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

    // First sign-in shows the 3-step welcome tour; skipping it marks
    // it seen, so a reload does not show it again.
    await expect(page.getByText('Welcome to Elite Exam Prep')).toBeVisible()
    await page.getByRole('button', { name: 'Skip tour' }).click()
    await page.reload()
    await page.waitForLoadState('networkidle')
    await expect(page.getByText('Welcome to Elite Exam Prep')).toHaveCount(0)
    await page.goto('/app/practice/new')
    // Phase 1 uses Radix checkbox/radio controls (buttons with roles),
    // not native inputs — select by role, as a keyboard/mouse user would.
    await page.getByRole('checkbox', { name: 'Calculus' }).click()
    await page.getByRole('radio', { name: '5 questions' }).click()
    await page.getByRole('button', { name: 'Start practice' }).click()
    // Cold dev-server compile of the session runner route can take
    // well over 20s on this box (the session itself is created fast —
    // POST /api/app/sessions 201 — the wait is the RSC compile).
    await page.waitForURL(/\/app\/practice\/session\//, { timeout: 90_000 })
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

  test('teacher opens class progress table and exports CSV', async ({ page }) => {
    await loginAs(page, TEACHER)
    await dismissTour(page)
    await page.goto('/portal/progress')
    await expect(page.getByRole('heading', { name: 'Class progress' })).toBeVisible()
    // DataTable rows: a student row with topic mastery.
    await expect(page.getByText('Sara', { exact: false }).first()).toBeVisible()
    const downloadPromise = page.waitForEvent('download', { timeout: 20_000 })
    await page.getByRole('button', { name: 'Export CSV' }).click()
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

  test('timed sessions hide hints from the browser and the server rejects late answers', async ({ page }) => {
    // Pick a grant-covered subject + topics as the super admin (setup only).
    const adminCtx = await playwrightRequest.newContext({ baseURL: 'http://localhost:3000' })
    const loginRes = await adminCtx.post('/api/users/login', {
      data: { email: 'admin@local.test', password: 'Admin1234!' },
    })
    expect(loginRes.ok()).toBeTruthy()
    const subjectsRes = await adminCtx.get('/api/subjects?limit=1&depth=0', { headers: API_HEADERS })
    const subjectId = (await subjectsRes.json()).docs?.[0]?.id
    expect(subjectId).toBeTruthy()
    const topicsRes = await adminCtx.get(`/api/topics?where[subject][equals]=${subjectId}&limit=2&depth=0`, { headers: API_HEADERS })
    const topicIds = ((await topicsRes.json()).docs ?? []).map((d: any) => String(d.id))
    expect(topicIds.length).toBeGreaterThan(0)

    // Sara starts a timed session through the API.
    await loginAs(page, STUDENT)
    const createRes = await page.request.post('/api/app/sessions', {
      headers: API_HEADERS,
      data: { subjectId: String(subjectId), topicIds, length: '5', mode: 'timed' },
    })
    expect(createRes.ok()).toBeTruthy()
    const sessionId = (await createRes.json()).sessionId as string

    // Hints never reach the browser in timed mode.
    const getRes = await page.request.get(`/api/app/sessions?id=${sessionId}`, { headers: API_HEADERS })
    expect(getRes.ok()).toBeTruthy()
    const sessionData = await getRes.json()
    expect(sessionData.questions.length).toBeGreaterThan(0)
    for (const q of sessionData.questions) {
      expect(q.hints ?? []).toHaveLength(0)
    }

    // Wind the session clock back past its limit + grace, as if the
    // student kept the tab open: the server must refuse the answer.
    const oldStart = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString()
    const patchRes = await adminCtx.patch(`/api/practiceSessions/${sessionId}`, {
      headers: API_HEADERS,
      data: { startedAt: oldStart },
    })
    expect(patchRes.ok()).toBeTruthy()
    const firstQuestion = sessionData.questions[0]
    const answerRes = await page.request.post('/api/app/sessions/answer', {
      headers: API_HEADERS,
      data: {
        sessionId,
        questionId: String(firstQuestion.id),
        response: '1',
        clientAttemptId: crypto.randomUUID(),
        index: 0,
      },
    })
    expect(answerRes.ok()).toBeTruthy()
    expect((await answerRes.json()).expired).toBe(true)

    // The expired session is completed, with the rest unanswered.
    const afterRes = await page.request.get(`/api/app/sessions?id=${sessionId}`, { headers: API_HEADERS })
    expect((await afterRes.json()).session.status).toBe('completed')
  })

  test('mistake log shows wrong answers and Try again opens the question', async ({ page }) => {
    await loginAs(page, STUDENT)
    await dismissTour(page)
    await page.goto('/app/mistakes')
    await expect(page.getByRole('heading', { name: 'Mistake log' })).toBeVisible()
    // Sara's seeded attempts include wrong answers, so the log has
    // entries with a Try again action.
    const tryAgain = page.getByRole('link', { name: 'Try again' }).first()
    await expect(tryAgain).toBeVisible()
    await tryAgain.click()
    await page.waitForURL(/\/app\/practice\//, { timeout: 20_000 })
    await expect(page.getByRole('heading', { name: 'Practice' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Submit answer' })).toBeVisible()
  })

  test('teacher assigns a topic from the class heatmap and the student sees it on Today', async ({ page }) => {
    // Resolve the Demo Institute class id as the super admin (setup only).
    const adminCtx = await playwrightRequest.newContext({ baseURL: 'http://localhost:3000' })
    const loginRes = await adminCtx.post('/api/users/login', {
      data: { email: 'admin@local.test', password: 'Admin1234!' },
    })
    expect(loginRes.ok()).toBeTruthy()
    const orgRes = await adminCtx.get('/api/organizations?where[slug][equals]=demo-institute&limit=1&depth=0', { headers: API_HEADERS })
    const orgId = (await orgRes.json()).docs?.[0]?.id
    expect(orgId).toBeTruthy()
    const classesRes = await adminCtx.get(`/api/classes?where[organization][equals]=${orgId}&limit=1&depth=0`, { headers: API_HEADERS })
    const classId = (await classesRes.json()).docs?.[0]?.id
    expect(classId).toBeTruthy()

    await loginAs(page, TEACHER)
    await dismissTour(page)
    await page.goto(`/portal/classes/${classId}`)
    await expect(page.getByRole('tab', { name: 'Heatmap' })).toBeVisible()
    await expect(page.getByText('Sara', { exact: false }).first()).toBeVisible()
    // Warm the assignments route compile first: a cold dev-server
    // compile of that page can exceed the navigation timeout below.
    await page.request.get('/portal/assignments?new=1', { headers: API_HEADERS })
    // First topic column header: assign this topic (pre-filled dialog).
    await page.getByRole('link', { name: 'Assign this topic' }).first().click()
    await page.waitForURL(/\/portal\/assignments\?new=1/, { timeout: 60_000 })
    await expect(page.getByText(/Pre-filled/)).toBeVisible()
    const title = `E2E Heatmap Assignment ${Date.now()}`
    await page.locator('#assignment-title').fill(title)
    const due = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
    await page.locator('#assignment-due').fill(due)
    // The first submit compiles the API route on a cold dev server;
    // wait on the response itself rather than a fixed short window.
    const createPromise = page.waitForResponse(
      (res) => res.url().includes('/api/app/assignments') && res.request().method() === 'POST',
      { timeout: 90_000 },
    )
    await page.getByRole('button', { name: 'Create assignment' }).click()
    const createRes = await createPromise
    expect(createRes.ok()).toBeTruthy()
    await expect(page.getByText(title)).toBeVisible()

    // The student sees the new assignment on Today.
    await loginAs(page, STUDENT)
    await dismissTour(page)
    await expect(page).toHaveURL(/\/app/)
    // The rebuilt Today page lists an assignment in both "Up next"
    // and "Assigned to you" — either sighting proves the student
    // sees it; strict mode needs exactly one locator.
    await expect(page.getByText(title).first()).toBeVisible()

    // Clean up: delete the assignment so later runs start clean.
    const found = await adminCtx.get(`/api/assignments?where[title][equals]=${encodeURIComponent(title)}&limit=1&depth=0`, { headers: API_HEADERS })
    const doc = (await found.json()).docs?.[0]
    if (doc) {
      const delRes = await adminCtx.delete(`/api/assignments/${doc.id}`, { headers: API_HEADERS })
      expect(delRes.ok()).toBeTruthy()
    }
  })

  test('teacher opens a student profile with mastery chart and saves a private note', async ({ page }) => {
    const adminCtx = await playwrightRequest.newContext({ baseURL: 'http://localhost:3000' })
    const loginRes = await adminCtx.post('/api/users/login', {
      data: { email: 'admin@local.test', password: 'Admin1234!' },
    })
    expect(loginRes.ok()).toBeTruthy()
    const found = await adminCtx.get(`/api/users?where[email][equals]=${encodeURIComponent(STUDENT)}&limit=1&depth=0`, { headers: API_HEADERS })
    const saraId = (await found.json()).docs?.[0]?.id
    expect(saraId).toBeTruthy()

    await loginAs(page, TEACHER)
    await dismissTour(page)
    await page.goto(`/portal/students/${saraId}`)
    await expect(page.getByRole('heading', { name: /Sara/ })).toBeVisible()
    await expect(page.getByText('Mastery over time')).toBeVisible()
    await expect(page.locator('section[aria-label="Mastery over time"] svg').first()).toBeVisible()
    await expect(page.getByText('Private teacher notes')).toBeVisible()

    const note = `E2E note ${Date.now()}`
    await page.locator('#teacher-notes').fill(note)
    // The first save compiles the notes route on a cold dev server;
    // wait on the response itself rather than a fixed short window.
    const savePromise = page.waitForResponse(
      (res) => res.url().includes('/notes') && res.request().method() === 'PATCH',
      { timeout: 90_000 },
    )
    await page.getByRole('button', { name: 'Save notes' }).click()
    const saveRes = await savePromise
    expect(saveRes.ok()).toBeTruthy()
    await expect(page.getByText('Notes saved.')).toBeVisible()
    await page.reload()
    await expect(page.locator('#teacher-notes')).toHaveValue(note)

    // Clean up: clear the note so the seeded profile is unchanged.
    const clearRes = await page.request.patch(`/api/app/students/${saraId}/notes`, {
      headers: API_HEADERS,
      data: { teacherNotes: '' },
    })
    expect(clearRes.ok()).toBeTruthy()
  })

  test('weekly digest route requires CRON_SECRET and reports skipped sends without Brevo', async ({ page }) => {
    await loginAs(page, TEACHER)
    const noAuth = await page.request.get('/api/cron/weekly-digest', { headers: API_HEADERS })
    expect(noAuth.status()).toBe(401)
    const wrong = await page.request.get('/api/cron/weekly-digest', {
      headers: { ...API_HEADERS, Authorization: 'Bearer wrong-secret' },
    })
    expect(wrong.status()).toBe(401)
    const authed = await page.request.get('/api/cron/weekly-digest', {
      headers: { ...API_HEADERS, Authorization: 'Bearer e2e-test-cron-secret' },
    })
    expect(authed.ok()).toBeTruthy()
    const data = await authed.json()
    expect(data.ok).toBe(true)
    expect(data.orgs).toHaveLength(2)
    expect(data.digestsSent).toBe(0)
    expect(data.digestsSkippedNoEmail).toBe(2)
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

  test('CSV invite wizard previews an invalid row, sends only the valid row, and revoke deletes the invite', async ({
    page,
  }) => {
    const adminCtx = await playwrightRequest.newContext({ baseURL: 'http://localhost:3000' })
    const loginRes = await adminCtx.post('/api/users/login', {
      data: { email: 'admin@local.test', password: 'Admin1234!' },
    })
    expect(loginRes.ok()).toBeTruthy()

    const stamp = Date.now()
    const newEmail = `e2e-csv-${stamp}@example.com`
    await loginAs(page, ORG_ADMIN)
    await dismissTour(page)
    await page.goto('/portal/students/invite')
    await expect(page.getByRole('heading', { name: 'Invite students' })).toBeVisible()
    await page.locator('#csv-invite-paste').fill(
      `name,email,class\nCSV Student,${newEmail},Year 11 Maths\nBad Row,not-an-email,Year 11 Maths\n`,
    )
    await page.getByRole('button', { name: 'Preview rows' }).click()
    await expect(page.getByText('1 row(s) ready to send, 1 with errors')).toBeVisible()
    await expect(page.getByText('CSV Student')).toBeVisible()
    const sendPromise = page.waitForResponse(
      (res) => res.url().includes('/api/app/invites') && res.request().method() === 'POST',
      { timeout: 90_000 },
    )
    await page.getByRole('button', { name: 'Send 1 invite' }).click()
    const sendRes = await sendPromise
    expect(sendRes.ok()).toBeTruthy()
    await expect(page.getByText('1 invite(s) sent, 0 failed')).toBeVisible()

    // The invite exists; revoking it as the orgAdmin deletes it and
    // writes the invite.revoked audit row.
    const found = await adminCtx.get(
      `/api/invites?where[email][equals]=${encodeURIComponent(newEmail)}&limit=1&depth=0`,
      { headers: API_HEADERS },
    )
    const invite = (await found.json()).docs?.[0]
    expect(invite).toBeTruthy()
    const revokeRes = await page.request.post('/api/app/invites', {
      headers: API_HEADERS,
      data: { revokeInviteId: String(invite.id) },
    })
    expect(revokeRes.ok()).toBeTruthy()
    const gone = await adminCtx.get(
      `/api/invites?where[email][equals]=${encodeURIComponent(newEmail)}&limit=1&depth=0`,
      { headers: API_HEADERS },
    )
    expect((await gone.json()).docs ?? []).toHaveLength(0)
    const audit = await adminCtx.get('/api/auditLogs?where[action][equals]=invite.revoked&limit=5&sort=-createdAt&depth=0', {
      headers: API_HEADERS,
    })
    const auditDocs = (await audit.json()).docs ?? []
    expect(auditDocs.some((d: any) => String(d.targetId) === String(invite.id))).toBe(true)
  })

  test('org wizard creates an organization in the admin UI; the new orgAdmin accepts, signs in, and sees seats', async ({
    page,
  }) => {
    // Long journey on a slow dev box: admin-shell + wizard + portal
    // compiles plus two sign-ins exceed the 90s default.
    test.setTimeout(240_000)
    const stamp = Date.now()
    const adminCtx = await playwrightRequest.newContext({ baseURL: 'http://localhost:3000' })
    const loginRes = await adminCtx.post('/api/users/login', {
      data: { email: 'admin@local.test', password: 'Admin1234!' },
    })
    expect(loginRes.ok()).toBeTruthy()
    // A valid qualification → board → subject chain for the wizard:
    // start from a subject (every subject has both parents), rather
    // than picking the first board (some boards have no subjects).
    const subjects = await adminCtx.get('/api/subjects?limit=1&depth=0', { headers: API_HEADERS })
    const subject = (await subjects.json()).docs?.[0]
    expect(subject).toBeTruthy()
    const qualId = String(subject.qualification)
    const boardDoc = await adminCtx.get(`/api/boards/${subject.board}?depth=0`, { headers: API_HEADERS })
    const board = await boardDoc.json()
    const qualDoc = await adminCtx.get(`/api/qualifications/${qualId}?depth=0`, { headers: API_HEADERS })
    const qualName = (await qualDoc.json()).name as string
    expect(qualId && board?.id && subject?.id && qualName).toBeTruthy()

    // Part 1: the wizard UI creates an organization + grant + invite.
    const uiOrgName = `E2E Wizard Institute ${stamp}`
    const uiAdminEmail = `e2e-wizard-admin-${stamp}@example.com`
    await loginAs(page, 'admin@local.test', 'Admin1234!')
    await page.goto('/admin/create-organization')
    await expect(page.getByRole('heading', { name: 'Create organization' })).toBeVisible({ timeout: 30_000 })
    await page.locator('#org-name').fill(uiOrgName)
    await page.locator('#org-contact-email').fill(`e2e-wizard-${stamp}@example.com`)
    await page.getByRole('button', { name: 'Continue' }).click()
    await page.locator('#org-admin-email').fill(uiAdminEmail)
    await page.getByRole('button', { name: 'Continue' }).click()
    await page.locator('#grant-qualification').selectOption({ label: qualName })
    await page.locator('#grant-board').selectOption({ label: board.name })
    await page.locator('#grant-subject').selectOption({ label: subject.name })
    await page.getByRole('button', { name: 'Continue' }).click()
    const createPromise = page.waitForResponse(
      (res) => res.url().includes('/api/app/admin/organizations') && res.request().method() === 'POST',
      { timeout: 90_000 },
    )
    await page.getByRole('button', { name: 'Create organization' }).click()
    const createRes = await createPromise
    expect(createRes.ok()).toBeTruthy()
    await expect(page.getByRole('heading', { name: 'Organization created' })).toBeVisible()
    await expect(page.getByText('OrgAdmin invite sent')).toBeVisible()
    await expect(page.getByText(/10 seats/)).toBeVisible()

    // Part 2: the endpoint creates a second org and returns the dev
    // accept link; the new orgAdmin accepts, signs in, and the
    // portal settings page shows the grant's seats.
    const apiAdminEmail = `e2e-orgadmin-${stamp}@example.com`
    const wizardRes = await page.request.post('/api/app/admin/organizations', {
      headers: API_HEADERS,
      data: {
        name: `E2E Accept Institute ${stamp}`,
        type: 'institute',
        contactEmail: `e2e-accept-${stamp}@example.com`,
        orgAdminEmail: apiAdminEmail,
        grant: {
          qualificationId: String(qualId),
          boardId: String(board.id),
          subjectId: String(subject.id),
          seatLimit: 5,
          startDate: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
          endDate: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
        },
      },
    })
    expect(wizardRes.ok()).toBeTruthy()
    const wizardData = await wizardRes.json()
    expect(wizardData.orgAdmin.inviteCreated).toBe(true)
    const acceptUrl: string | undefined = wizardData.orgAdmin.acceptUrl
    expect(acceptUrl, 'dev accept link returned').toBeTruthy()

    await page.goto(acceptUrl!)
    await page.locator('#name').fill('E2E OrgAdmin')
    await page.locator('#password').fill(DEMO_PASSWORD)
    await page.getByRole('button', { name: 'Accept invite and set password' }).click()
    await page.waitForURL(/\/login/, { timeout: 20_000 })
    await loginAs(page, apiAdminEmail)
    await expect(page).toHaveURL(/\/portal/)
    // Staff welcome tour appears on first sign-in.
    await expect(page.getByText('Welcome to Elite Exam Prep')).toBeVisible()
    await page.getByRole('button', { name: 'Skip tour' }).click()
    await page.goto('/portal/settings')
    await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()
    await expect(page.getByText('Seats and exam access')).toBeVisible()
    await expect(page.getByText(/0\s*\/\s*5/)).toBeVisible()

    // Clean up: user, invites, grants, then both organizations.
    const cleanupOrg = async (orgName: string, adminEmail?: string) => {
      const orgFound = await adminCtx.get(
        `/api/organizations?where[name][equals]=${encodeURIComponent(orgName)}&limit=1&depth=0`,
        { headers: API_HEADERS },
      )
      const org = (await orgFound.json()).docs?.[0]
      if (!org) return
      if (adminEmail) {
        const userFound = await adminCtx.get(
          `/api/users?where[email][equals]=${encodeURIComponent(adminEmail)}&limit=1&depth=0`,
          { headers: API_HEADERS },
        )
        const u = (await userFound.json()).docs?.[0]
        if (u) await adminCtx.delete(`/api/users/${u.id}`, { headers: API_HEADERS })
        const invFound = await adminCtx.get(
          `/api/invites?where[email][equals]=${encodeURIComponent(adminEmail)}&limit=1&depth=0`,
          { headers: API_HEADERS },
        )
        const inv = (await invFound.json()).docs?.[0]
        if (inv) await adminCtx.delete(`/api/invites/${inv.id}`, { headers: API_HEADERS })
      }
      const grantsFound = await adminCtx.get(
        `/api/examAccess?where[organization][equals]=${org.id}&limit=10&depth=0`,
        { headers: API_HEADERS },
      )
      for (const g of (await grantsFound.json()).docs ?? []) {
        await adminCtx.delete(`/api/examAccess/${g.id}`, { headers: API_HEADERS })
      }
      await adminCtx.delete(`/api/organizations/${org.id}`, { headers: API_HEADERS })
    }
    await cleanupOrg(`E2E Accept Institute ${stamp}`, apiAdminEmail)
    await cleanupOrg(uiOrgName, uiAdminEmail)
  })

  test('audit entry appears after a grant change; teachers are blocked from /portal/audit', async ({ page }) => {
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
        seatLimit: 77,
        startDate: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
        endDate: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
        isActive: true,
      },
    })
    expect(createRes.ok()).toBeTruthy()
    const created = await createRes.json()

    const orgRes = await adminCtx.get(`/api/organizations/${grant.organization}`, { headers: API_HEADERS })
    const orgDoc = await orgRes.json()
    const slug = String(orgDoc.slug ?? '')
    const staffEmail = slug.includes('rivera') ? 'rivera@example.com' : ORG_ADMIN
    await loginAs(page, staffEmail)
    await dismissTour(page)
    await page.goto('/portal/audit')
    await expect(page.getByRole('heading', { name: 'Audit log' })).toBeVisible()
    await expect(page.getByText('grant.created').first()).toBeVisible()

    await loginAs(page, TEACHER)
    await page.goto('/portal/audit')
    await expect(page.getByText('Not available')).toBeVisible()
    await expect(page.getByRole('link', { name: 'Audit log' })).toHaveCount(0)

    await adminCtx.delete(`/api/examAccess/${created.doc?.id ?? created.id}`, { headers: API_HEADERS })
  })

  test('unauthenticated /app and /portal requests redirect to /login with the requested page preserved', async () => {
    const anon = await playwrightRequest.newContext({ baseURL: 'http://localhost:3000' })
    const appRes = await anon.get('/app/mistakes', { maxRedirects: 0 })
    expect(appRes.status()).toBe(307)
    expect(appRes.headers()['location'] ?? '').toContain('/login?next=')
    expect(appRes.headers()['location'] ?? '').toContain('mistakes')
    const portalRes = await anon.get('/portal/classes?tab=heatmap', { maxRedirects: 0 })
    expect(portalRes.status()).toBe(307)
    expect(portalRes.headers()['location'] ?? '').toContain('classes')
  })
})
