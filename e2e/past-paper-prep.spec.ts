import { expect, request as playwrightRequest, test } from '@playwright/test'
import { API_HEADERS, dismissTour, loginAs, STUDENT } from './helpers'

const SUPERADMIN = 'admin@local.test'
const SUPERADMIN_PASSWORD = 'Admin1234!'
const TOPIC_SLUG = 'prep-spike-topic'
const PAPER_SLUG = 'prep-spike-qp-11'

// Short extracted-text shape of a real 9709 QP (bare question
// numbers, [n] marks, (a)/(b) parts, trailing MCQ mark, dotted
// answer space, barcode/(cid:) furniture, end-of-paper matter).
const EXTRACTED_TEXT = [
  'Cambridge International AS & A Level',
  'MATHEMATICS 9709/11',
  'Paper 1 Pure Mathematics 1 October/November 2025',
  'INSTRUCTIONS',
  'Answer all questions.',
  'The total mark for this paper is 75.',
  '*4216415623*',
  '(cid:44)(cid:1)(cid:1)(cid:1)(cid:9)(cid:1)(cid:2)(cid:44)',
  '1 Find the set of values of the constant k for which the quadratic equation',
  '3kx2+(k+8)x+3 = 0',
  'has two distinct real roots. [4]',
  '....................................................................................................................................................................',
  '2 (a) Differentiate f(x) = 3x^2 - 5x + 2 with respect to x. [2]',
  '(b) Hence find the gradient of the curve y = f(x) at x = 2. [2]',
  '[Total: 4]',
  '3 Which of the following is equal to (x^2)^3?',
  'A. x^5',
  'B. x^6',
  'C. x^8',
  'D. 3x^2',
  '[1]',
  'Additional Page',
  'If you use the following lined page to complete the answer(s) to any question(s), the question',
  '1. Write the number here.',
].join('\n')

type ApiCtx = Awaited<ReturnType<typeof superAdminContext>>

async function superAdminContext() {
  const ctx = await playwrightRequest.newContext({ baseURL: 'http://localhost:3000' })
  const loginRes = await ctx.post('/api/users/login', {
    headers: API_HEADERS,
    data: { email: SUPERADMIN, password: SUPERADMIN_PASSWORD },
  })
  expect(loginRes.ok()).toBeTruthy()
  return ctx
}

async function findOne(ctx: ApiCtx, collection: string, where: string) {
  const res = await ctx.get(`/api/${collection}?${where}&limit=1`, { headers: API_HEADERS })
  expect(res.ok()).toBeTruthy()
  return (await res.json()).docs?.[0] as any
}

async function upsertQuestion(ctx: ApiCtx, topicId: string, pastPaperId: string, spec: Record<string, unknown>) {
  const existing = await findOne(ctx, 'questions', `where[slug][equals]=${spec.slug}`)
  if (existing) {
    const patched = await ctx.patch(`/api/questions/${existing.id}`, {
      headers: API_HEADERS,
      data: { ...spec, topic: topicId, pastPaper: pastPaperId, isActive: true },
    })
    expect(patched.ok()).toBeTruthy()
    return (await patched.json()).doc
  }
  const created = await ctx.post('/api/questions', {
    headers: API_HEADERS,
    data: { ...spec, topic: topicId, pastPaper: pastPaperId },
  })
  const createdBody = await created.json().catch(() => null)
  expect(created.ok(), JSON.stringify(createdBody)).toBeTruthy()
  return createdBody.doc
}

test.describe.serial('Past-paper preparation: provenance, importance weighting, review-only extraction', () => {
  let topicId: string
  let weightTopicId: string
  let pastPaperId: string
  let createdSessionId: string | null = null
  let importantId: string
  let signalId: string
  let plainId: string
  let weightImportantId: string
  const createdQuestionIds: string[] = []

  test.beforeAll(async () => {
    const ctx = await superAdminContext()
    const subject = await findOne(ctx, 'subjects', 'where[slug][equals]=a-level-mathematics')
    expect(subject, 'seeded A-Level Mathematics subject').toBeTruthy()

    let topic = await findOne(ctx, 'topics', `where[slug][equals]=${TOPIC_SLUG}`)
    if (!topic) {
      const res = await ctx.post('/api/topics', {
        headers: API_HEADERS,
        data: { name: 'Prep Spike Topic', slug: TOPIC_SLUG, subject: subject.id, syllabusWeight: 0 },
      })
      expect(res.ok()).toBeTruthy()
      topic = (await res.json()).doc
    }
    topicId = String(topic.id)

    let paper = await findOne(ctx, 'pastPapers', `where[slug][equals]=${PAPER_SLUG}`)
    if (!paper) {
      const res = await ctx.post('/api/pastPapers', {
        headers: API_HEADERS,
        data: {
          title: 'A-Level Mathematics — Oct/Nov 2025 — Paper 1 (Question Paper)',
          slug: PAPER_SLUG,
          subject: subject.id,
          year: 2025,
          session: 'oct-nov',
          type: 'qp',
          paperNumber: 1,
          variant: 1,
          filename: '9709_w25_qp_11.pdf',
          paperKey: 'prep-2025-oct-nov-qp-1-1',
          sourceUrl: 'https://example.invalid/prep-spike.pdf',
          extractedText: EXTRACTED_TEXT,
          status: 'draft',
          isActive: true,
        },
      })
      expect(res.ok()).toBeTruthy()
      paper = (await res.json()).doc
    }
    pastPaperId = String(paper.id)

    const mk = (slug: string, token: string, extra: Record<string, unknown>) =>
      upsertQuestion(ctx, topicId, pastPaperId, {
        slug,
        text: `${token} question about quadratic roots: find the value of x.`,
        answerType: 'numeric',
        correctAnswer: '3',
        marks: 2,
        difficulty: 'easy',
        ...extra,
      })
    const important = await mk('prep-spike-important-q', 'PrepSpikeImportant', {
      isImportant: true,
      importanceScore: 4,
      yearsSeen: 4,
      timesSeen: 6,
    })
    const signal = await mk('prep-spike-signal-q', 'PrepSpikeSignal', {
      isImportant: false,
      importanceScore: 3,
      yearsSeen: 3,
      timesSeen: 3,
    })
    const plain = await mk('prep-spike-plain-q', 'PrepSpikePlain', {
      isImportant: false,
      importanceScore: 0,
      yearsSeen: 1,
      timesSeen: 1,
    })
    importantId = String(important.id)
    signalId = String(signal.id)
    plainId = String(plain.id)
    createdQuestionIds.push(importantId, signalId, plainId)

    // Dedicated weighting topic: exactly two questions, only one
    // of them important. (The main spike topic cannot prove
    // first-place deterministically: its signal question also
    // qualifies for weighting via the 3-year signal, by design.)
    let weightTopic = await findOne(ctx, 'topics', 'where[slug][equals]=prep-weight-topic')
    if (!weightTopic) {
      const res = await ctx.post('/api/topics', {
        headers: API_HEADERS,
        data: { name: 'Prep Weight Topic', slug: 'prep-weight-topic', subject: subject.id, syllabusWeight: 0 },
      })
      expect(res.ok()).toBeTruthy()
      weightTopic = (await res.json()).doc
    }
    weightTopicId = String(weightTopic.id)
    const weightImportant = await upsertQuestion(ctx, weightTopicId, pastPaperId, {
      slug: 'prep-weight-important-q',
      text: 'PrepWeightImportant question about quadratic roots: find the value of x.',
      answerType: 'numeric',
      correctAnswer: '3',
      marks: 2,
      difficulty: 'easy',
      isImportant: true,
      importanceScore: 4,
      yearsSeen: 4,
      timesSeen: 6,
    })
    const weightPlain = await upsertQuestion(ctx, weightTopicId, pastPaperId, {
      slug: 'prep-weight-plain-q',
      text: 'PrepWeightPlain question about quadratic roots: find the value of x.',
      answerType: 'numeric',
      correctAnswer: '3',
      marks: 2,
      difficulty: 'easy',
      isImportant: false,
      importanceScore: 0,
      yearsSeen: 1,
      timesSeen: 1,
    })
    weightImportantId = String(weightImportant.id)
    createdQuestionIds.push(weightImportantId, String(weightPlain.id))
    await ctx.dispose()
  })

  test('provenance link is staff-only; students get the marker, never the link', async ({ page }) => {
    const ctx = await superAdminContext()
    const asAdmin = await ctx.get(`/api/questions/${importantId}`, { headers: API_HEADERS })
    expect(asAdmin.ok()).toBeTruthy()
    const adminDoc = await asAdmin.json()
    expect(String(adminDoc.doc?.pastPaper?.id ?? adminDoc.doc?.pastPaper ?? adminDoc.pastPaper?.id ?? adminDoc.pastPaper)).toBe(pastPaperId)
    await ctx.dispose()

    await loginAs(page, STUDENT)
    await dismissTour(page)
    const asStudent = await page.request.get(`/api/questions/${importantId}`, { headers: API_HEADERS })
    expect(asStudent.ok()).toBeTruthy()
    const studentDoc = await asStudent.json()
    const doc = studentDoc.doc ?? studentDoc
    expect(doc, 'student must never receive the pastPaper link').not.toHaveProperty('pastPaper')
    expect(doc.isImportant).toBe(true)
    expect(doc.importanceScore).toBe(4)
    expect(doc.yearsSeen).toBe(4)
  })

  test('library shows "Most important" for the human flag and "Frequently asked" for the signal', async ({ page }) => {
    await loginAs(page, STUDENT)
    await dismissTour(page)
    await page.goto('/app/library?q=PrepSpikeImportant')
    await page.waitForLoadState('networkidle')
    await expect(page.getByText('Most important')).toBeVisible()
    await page.goto('/app/library?q=PrepSpikeSignal')
    await page.waitForLoadState('networkidle')
    await expect(page.getByText('Frequently asked')).toBeVisible()
    await expect(page.getByText('Most important')).toHaveCount(0)
    await page.goto('/app/library?q=PrepSpikePlain')
    await page.waitForLoadState('networkidle')
    await expect(page.getByText('Most important')).toHaveCount(0)
    await expect(page.getByText('Frequently asked')).toHaveCount(0)
  })

  test('session weighting: the important question surfaces first in the spike topic', async ({ page }) => {
    await loginAs(page, STUDENT)
    await dismissTour(page)
    const subjectRes = await page.request.get('/api/subjects?where[slug][equals]=a-level-mathematics&limit=1', {
      headers: API_HEADERS,
    })
    expect(subjectRes.ok()).toBeTruthy()
    const subject = (await subjectRes.json()).docs?.[0]
    expect(subject).toBeTruthy()
    // Length must be 5/10/20 (API schema); the weighting topic
    // holds exactly 2 questions, so a length-5 session returns
    // both — and the important one must surface FIRST
    // (difficulty-bucket fill + shortfall fill both use selection
    // order, and only one question is flagged important here).
    const created = await page.request.post('/api/app/sessions', {
      headers: API_HEADERS,
      data: { subjectId: String(subject.id), topicIds: [weightTopicId], length: '5', mode: 'practice' },
    })
    const createdBody = await created.json().catch(() => null)
    expect(created.ok(), JSON.stringify(createdBody)).toBeTruthy()
    const { sessionId } = createdBody
    createdSessionId = String(sessionId)
    const fetched = await page.request.get(`/api/app/sessions?id=${sessionId}`, { headers: API_HEADERS })
    expect(fetched.ok()).toBeTruthy()
    const body = await fetched.json()
    expect(body.questions).toHaveLength(2)
    expect(String(body.questions[0].id)).toBe(weightImportantId)
    expect(body.questions[0].importance.label).toBe('most-important')
    expect(body.questions[0], 'session projection must never carry the pastPaper link').not.toHaveProperty('pastPaper')
  })

  test('OCR bridge parses the past paper into review rows and blocks saving without topic/answer', async ({ page }) => {
    await loginAs(page, SUPERADMIN, SUPERADMIN_PASSWORD)
    await page.goto(`/admin/ocr?pastPaper=${pastPaperId}`)
    await page.waitForLoadState('networkidle')
    await expect(page.getByText(/no re-OCR needed/)).toBeVisible({ timeout: 30_000 })
    await expect(page.getByText('3 question(s) found, 3 selected.')).toBeVisible()
    await expect(page.getByText('Question 1').first()).toBeVisible()
    await expect(page.getByText('Question 2')).toBeVisible()
    await expect(page.getByText('Question 3')).toBeVisible()
    await expect(page.getByText(/linked to that past paper/)).toBeVisible()
    // Every row is blocked: no topic and no correct answer yet.
    await expect(page.getByText(/Still needed:/).first()).toBeVisible()
    await page.getByRole('button', { name: 'Save 3 question(s) to the schema' }).first().click()
    await expect(page.getByText(/Some questions still need a topic or a correct answer/)).toBeVisible()
    // Nothing was written: no question with the OCR slug prefix exists.
    const ctx = await superAdminContext()
    const leaked = await findOne(ctx, 'questions', 'where[slug][equals]=9709-w25-qp-11-q1')
    expect(leaked).toBeFalsy()
    await ctx.dispose()
  })

  test('import route rejects an unknown pastPaperId, previews without writing, and links a known one on confirm', async () => {
    const ctx = await superAdminContext()
    const row = JSON.stringify([
      {
        slug: 'prep-spike-import-q',
        topicSlug: TOPIC_SLUG,
        text: 'PrepSpikeImport question about quadratic roots: find the value of x.',
        answerType: 'numeric',
        correctAnswer: '3',
        marks: 2,
        difficulty: 'easy',
      },
    ])
    const bad = await ctx.post('/api/app/questions/import', {
      headers: API_HEADERS,
      data: { format: 'json', data: row, confirm: false, pastPaperId: '00000000-0000-0000-0000-000000000000' },
    })
    expect(bad.status()).toBe(400)

    const preview = await ctx.post('/api/app/questions/import', {
      headers: API_HEADERS,
      data: { format: 'json', data: row, confirm: false, pastPaperId: pastPaperId },
    })
    expect(preview.ok()).toBeTruthy()
    expect((await preview.json()).counts.valid).toBe(1)
    expect(await findOne(ctx, 'questions', 'where[slug][equals]=prep-spike-import-q')).toBeFalsy()

    const confirmed = await ctx.post('/api/app/questions/import', {
      headers: API_HEADERS,
      data: { format: 'json', data: row, confirm: true, pastPaperId: pastPaperId },
    })
    expect(confirmed.ok()).toBeTruthy()
    const saved = await findOne(ctx, 'questions', 'where[slug][equals]=prep-spike-import-q')
    expect(saved).toBeTruthy()
    expect(String(saved.pastPaper?.id ?? saved.pastPaper)).toBe(pastPaperId)
    createdQuestionIds.push(String(saved.id))
    await ctx.dispose()
  })

  test.afterAll(async () => {
    // Remove everything this spec created so later specs see a
    // seeded database: leftover topics add per-student-per-topic
    // rows to the portal progress table and push seeded students
    // off its first page (that broke the journeys spec's Sara
    // assertion in an earlier run). Questions are hard-deleted
    // first so no deactivated row keeps referencing a topic;
    // failures are ignored — a re-run's beforeAll upserts.
    const ctx = await superAdminContext()
    for (const id of createdQuestionIds) {
      await ctx.delete(`/api/questions/${id}`, { headers: API_HEADERS }).catch(() => null)
    }
    if (createdSessionId) {
      await ctx.delete(`/api/practiceSessions/${createdSessionId}`, { headers: API_HEADERS }).catch(() => null)
    }
    await ctx.delete(`/api/pastPapers/${pastPaperId}`, { headers: API_HEADERS }).catch(() => null)
    await ctx.delete(`/api/topics/${topicId}`, { headers: API_HEADERS }).catch(() => null)
    await ctx.delete(`/api/topics/${weightTopicId}`, { headers: API_HEADERS }).catch(() => null)
    await ctx.dispose()
  })
})
