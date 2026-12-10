import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, request as playwrightRequest, test } from '@playwright/test'
import { API_HEADERS, dismissTour, loginAs, STUDENT } from './helpers'

const SUPERADMIN = 'admin@local.test'
const SUPERADMIN_PASSWORD = 'Admin1234!'
const FIXTURE = readFileSync(join(process.cwd(), 'tests/fixtures/past-papers-9709.json'), 'utf8')

async function superAdminContext() {
  const ctx = await playwrightRequest.newContext({ baseURL: 'http://localhost:3000' })
  const loginRes = await ctx.post('/api/users/login', {
    headers: API_HEADERS,
    data: { email: SUPERADMIN, password: SUPERADMIN_PASSWORD },
  })
  expect(loginRes.ok()).toBeTruthy()
  return ctx
}

async function findPastPaperBySlug(ctx: { get: (url: string, opts?: any) => Promise<any> }, slug: string) {
  const res = await ctx.get(`/api/pastPapers?where[slug][equals]=${slug}&limit=1`, { headers: API_HEADERS })
  expect(res.ok()).toBeTruthy()
  return (await res.json()).docs?.[0]
}

test.describe.serial('Past-paper PDFs (partner import, grant-scoped browse, OCR bridge)', () => {
  test('superAdmin imports the fixture: preview writes nothing, confirm creates drafts and pairs QP/MS', async ({ page }) => {
    await loginAs(page, SUPERADMIN, SUPERADMIN_PASSWORD)
    const preview = await page.request.post('/api/app/past-papers/import', {
      headers: API_HEADERS,
      data: { data: FIXTURE, confirm: false },
    })
    expect(preview.ok()).toBeTruthy()
    const previewData = await preview.json()
    expect(previewData.code).toBe('9709')
    expect(previewData.wouldImport).toBe(3)
    expect(previewData.skipped).toBe(0)

    const confirmed = await page.request.post('/api/app/past-papers/import', {
      headers: API_HEADERS,
      data: { data: FIXTURE, confirm: true },
    })
    expect(confirmed.ok()).toBeTruthy()
    const result = await confirmed.json()
    expect(result.created + result.updated).toBe(3)
    expect(result.paired).toBe(1)

    // Drafts are invisible to students until published: the QP row
    // exists for the superAdmin but carries no published status.
    const qp = await findPastPaperBySlug(page.request, '9709-s24-qp-11')
    expect(qp.status).toBe('draft')
    expect(qp.pairedPaper).toBeTruthy()
    const ms = await findPastPaperBySlug(page.request, '9709-s24-ms-11')
    expect(String(ms.pairedPaper?.id ?? ms.pairedPaper)).toBe(String(qp.id))
  })

  test('student browse shows published granted-subject papers grouped by year/session, hides drafts and ungranted subjects, never leaks extracted text', async ({ page }) => {
    // Publish the fixture rows as superAdmin (import leaves drafts).
    const adminCtx = await superAdminContext()
    for (const slug of ['9709-s24-qp-11', '9709-s24-ms-11', '9709-w24-qp-11']) {
      const doc = await findPastPaperBySlug(adminCtx, slug)
      expect(doc, slug).toBeTruthy()
      const patched = await adminCtx.patch(`/api/pastPapers/${doc.id}`, {
        headers: API_HEADERS,
        data: { status: 'published' },
      })
      expect(patched.ok()).toBeTruthy()
    }
    // An ungranted-subject paper: a new subject with no grant for
    // Sara's organization, published, must stay invisible to her.
    const quals = await (await adminCtx.get('/api/qualifications?limit=5', { headers: API_HEADERS })).json()
    const qualId = quals.docs[0].id
    const subjectRes = await adminCtx.post('/api/subjects', {
      headers: API_HEADERS,
      data: { name: 'Past Paper Test Subject', slug: 'past-paper-test-subject', qualification: qualId },
    })
    expect(subjectRes.ok()).toBeTruthy()
    const testSubject = await subjectRes.json()
    const hiddenRes = await adminCtx.post('/api/pastPapers', {
      headers: API_HEADERS,
      data: {
        title: 'Hidden — Oct/Nov 2024 — Paper 1 (Question Paper)',
        slug: 'hidden-test-qp-11',
        subject: testSubject.doc.id,
        year: 2024,
        session: 'oct-nov',
        type: 'qp',
        paperNumber: 1,
        variant: 1,
        filename: 'hidden_test_qp_11.pdf',
        paperKey: 'hidden-2024-oct-nov-qp-1-1',
        sourceUrl: 'https://example.invalid/hidden.pdf',
        status: 'published',
        isActive: true,
      },
    })
    expect(hiddenRes.ok()).toBeTruthy()
    await adminCtx.dispose()

    await loginAs(page, STUDENT)
    await dismissTour(page)
    // REST as the student: no extractedText anywhere, and the
    // ungranted-subject row is absent from the list.
    const listRes = await page.request.get('/api/pastPapers?limit=100', { headers: API_HEADERS })
    expect(listRes.ok()).toBeTruthy()
    const docs = (await listRes.json()).docs ?? []
    expect(docs.length).toBeGreaterThan(0)
    for (const doc of docs) {
      expect(doc, 'extractedText must never reach a student').not.toHaveProperty('extractedText')
    }
    expect(docs.some((d: any) => d.slug === 'hidden-test-qp-11')).toBe(false)
    expect(docs.some((d: any) => d.slug === '9709-s24-qp-11')).toBe(true)

    // Browse UI: subject id for A-Level Mathematics, then the
    // grouped section with pairing visible.
    const subjectsRes = await page.request.get('/api/subjects?limit=10', { headers: API_HEADERS })
    const subjects = (await subjectsRes.json()).docs ?? []
    const aLevel = subjects.find((s: any) => s.slug === 'a-level-mathematics')
    expect(aLevel).toBeTruthy()
    await page.goto(`/app/study?subject=${aLevel.id}`)
    await page.waitForLoadState('networkidle')
    await expect(page.getByRole('heading', { name: 'Past paper PDFs' })).toBeVisible()
    await expect(page.getByTestId('past-paper-group').first()).toBeVisible()
    await expect(page.getByText('Paper 1 · Variant 1 — Question paper').first()).toBeVisible()
    // Groups sort newest year first, so the first link is a seeded
    // 2026 row (real PapaCambridge URL); the fixture rows (2024,
    // example.invalid URLs) follow in the 2024 group.
    const fixtureLinks = page.locator('[data-testid="past-paper-link"][href*="example.invalid"]')
    await expect(fixtureLinks).toHaveCount(3)
    await expect(fixtureLinks.first()).toHaveAttribute('target', '_blank')
    await expect(page.locator('[data-testid="past-paper-link"][href*="papacambridge"]')).toHaveCount(4)
    await expect(page.getByTestId('past-paper-paired-link').first()).toHaveText('Mark scheme')

    // The ungranted subject is not available in the study library.
    await page.goto(`/app/study?subject=${testSubject.doc.id}`)
    await page.waitForLoadState('networkidle')
    await expect(page.getByText("That subject isn't available")).toBeVisible()
  })

  test('OCR bridge prefills /admin/ocr with a past paper’s extracted text', async ({ page }) => {
    const adminCtx = await superAdminContext()
    const qp = await findPastPaperBySlug(adminCtx, '9709-s24-qp-11')
    expect(qp.extractedText, 'superAdmin REST sees extractedText').toContain('Solve 3x')
    await adminCtx.dispose()

    await loginAs(page, SUPERADMIN, SUPERADMIN_PASSWORD)
    await page.goto(`/admin/ocr?pastPaper=${qp.id}`)
    await page.waitForLoadState('networkidle')
    await expect(page.getByText(/no re-OCR needed/)).toBeVisible({ timeout: 30_000 })
    const sourceBox = page.getByPlaceholder(/Extracted text appears here/)
    await expect(sourceBox).toHaveValue(/Solve 3x - 7 = 11/)
  })

  test.afterAll(async () => {
    // Remove everything this spec created so re-runs start clean:
    // fixture rows, the ungranted test subject + its row.
    const adminCtx = await superAdminContext()
    for (const slug of ['9709-s24-qp-11', '9709-s24-ms-11', '9709-w24-qp-11', 'hidden-test-qp-11']) {
      const doc = await findPastPaperBySlug(adminCtx, slug)
      if (doc) await adminCtx.delete(`/api/pastPapers/${doc.id}`, { headers: API_HEADERS })
    }
    const subjectRes = await adminCtx.get('/api/subjects?where[slug][equals]=past-paper-test-subject&limit=1', {
      headers: API_HEADERS,
    })
    const subject = (await subjectRes.json()).docs?.[0]
    if (subject) await adminCtx.delete(`/api/subjects/${subject.id}`, { headers: API_HEADERS })
    await adminCtx.dispose()
  })
})
