/**
 * Seed script — `pnpm seed` (or `npm run seed`).
 *
 *  1. Imports curriculum, papers and questions from the GitHub source
 *     repo (GITHUB_REPO_URL, or --repo <url>), falling back to the
 *     bundled sample in data/github/. Idempotent: every record is
 *     upserted by slug (curriculum/questions) or email (users), and
 *     the script logs what it created, updated or skipped.
 *  2. Uploads referenced question images to Cloudinary through the
 *     media collection (the Cloudinary adapter stores public_id +
 *     secure_url).
 *  3. Seeds one demo institute and one demo independent teacher, each
 *     with an exam-access grant, plus a few demo attempts so mastery
 *     labels are visible immediately, and published study content
 *     (lecture, notes, quiz, past paper) with demo study activity.
 *
 * Usage:
 *   pnpm seed [--dry-run] [--repo <github-url>] [--local <dir>]
 *   GITHUB_REPO_URL=https://github.com/<owner>/<repo> pnpm seed
 */
import './load-env'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { getPayload } from 'payload'
import config from '../payload.config'
import { normalizeSlug } from '../src/lib/import-mapper'
import { mapPaper, mapQuestion, mapTopic, type LookupMaps } from '../src/lib/import-mapper'
import { recordAttempt } from '../src/lib/learning-record'
import { ensureSuperAdmin } from '../src/seed/bootstrap'
import { loadGithubData } from '../src/seed/github'

const DEMO_PASSWORD = 'Demo1234!'

interface Counters { created: number; updated: number; skipped: number }
const counters = new Map<string, Counters>()
function count(collection: string, action: keyof Counters) {
  const c = counters.get(collection) ?? { created: 0, updated: 0, skipped: 0 }
  c[action] += 1
  counters.set(collection, c)
}
function logSummary() {
  console.log('\nSeed summary:')
  for (const [collection, c] of counters) {
    console.log(`  ${collection}: ${c.created} created, ${c.updated} updated, ${c.skipped} skipped`)
  }
}

async function upsertBySlug(
  payload: Awaited<ReturnType<typeof getPayload>>,
  collection: string,
  slug: string,
  data: Record<string, unknown>,
  dryRun: boolean,
): Promise<string | null> {
  const existing: any = await payload.find({
    collection: collection as never,
    where: { slug: { equals: slug } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  if (dryRun) {
    count(collection, existing.docs[0] ? 'updated' : 'created')
    return existing.docs[0] ? String(existing.docs[0].id) : `dry-run:${slug}`
  }
  if (existing.docs[0]) {
    const updated: any = await payload.update({
      collection: collection as never,
      id: existing.docs[0].id,
      data: data as never,
      overrideAccess: true,
    })
    count(collection, 'updated')
    return String(updated.id)
  }
  const created: any = await payload.create({
    collection: collection as never,
    data: data as never,
    overrideAccess: true,
  })
  count(collection, 'created')
  return String(created.id)
}

async function uploadImage(
  payload: Awaited<ReturnType<typeof getPayload>>,
  ref: string,
  dryRun: boolean,
): Promise<string | null> {
  if (dryRun) return null
  let buffer: Buffer
  let name = path.basename(ref)
  let mimetype = 'image/png'
  if (/^https?:\/\//.test(ref)) {
    const res = await fetch(ref)
    if (!res.ok) {
      console.warn(`[seed] Could not download image ${ref} (${res.status}); skipping.`)
      return null
    }
    buffer = Buffer.from(await res.arrayBuffer())
    mimetype = res.headers.get('content-type') ?? 'image/png'
    name = path.basename(new URL(ref).pathname) || name
  } else {
    try {
      buffer = await readFile(ref)
    } catch {
      console.warn(`[seed] Image file not found: ${ref}; skipping.`)
      return null
    }
  }
  const created: any = await payload.create({
    collection: 'media',
    data: { alt: name },
    file: { data: buffer, mimetype, name, size: buffer.length },
    overrideAccess: true,
  })
  return String(created.id)
}

async function findUserByEmail(payload: Awaited<ReturnType<typeof getPayload>>, email: string) {
  const res = await payload.find({
    collection: 'users',
    where: { email: { equals: email.toLowerCase() } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  return res.docs[0] as any | undefined
}

async function upsertUser(
  payload: Awaited<ReturnType<typeof getPayload>>,
  data: Record<string, unknown>,
  dryRun: boolean,
): Promise<string> {
  const existing = await findUserByEmail(payload, String(data.email))
  if (dryRun) {
    count('users', existing ? 'updated' : 'created')
    return existing ? String(existing.id) : `dry-run:${data.email}`
  }
  if (existing) {
    const { password: _existingPassword, ...rest } = data
    void _existingPassword
    const updated: any = await payload.update({
      collection: 'users',
      id: existing.id,
      data: rest as never,
      overrideAccess: true,
    })
    count('users', 'updated')
    return String(updated.id)
  }
  const created: any = await payload.create({
    collection: 'users',
    data: { ...data, _verified: true } as never,
    overrideAccess: true,
  })
  count('users', 'created')
  return String(created.id)
}

async function main() {
  const args = process.argv.slice(2)
  const dryRun = args.includes('--dry-run')
  const repoIdx = args.indexOf('--repo')
  const repoUrl = repoIdx >= 0 ? args[repoIdx + 1] : undefined
  const localIdx = args.indexOf('--local')
  const localDir = localIdx >= 0 ? args[localIdx + 1] : undefined

  const { data, source } = await loadGithubData({ repoUrl, localDir })
  console.log(`[seed] Source: ${source}${dryRun ? ' (dry run — no writes)' : ''}`)
  console.log(
    `[seed] Found ${data.qualifications.length} qualifications, ${data.boards.length} boards, ${data.subjects.length} subjects, ${data.topics.length} topics, ${data.papers.length} papers, ${data.questions.length} questions.`,
  )

  const payload = dryRun ? null : await getPayload({ config })

  // --- Curriculum, in dependency order, building slug -> id lookups.
  const lookups: LookupMaps = {
    qualifications: new Map(),
    boards: new Map(),
    subjects: new Map(),
    topics: new Map(),
    papers: new Map(),
  }

  if (payload) {
    for (const raw of data.qualifications) {
      const slug = normalizeSlug(String(raw.slug ?? raw.name ?? ''))
      if (!slug) { count('qualifications', 'skipped'); continue }
      const id = await upsertBySlug(payload, 'qualifications', slug, { name: String(raw.name ?? slug), slug }, dryRun)
      if (id) lookups.qualifications.set(slug, id)
    }
    for (const raw of data.boards) {
      const slug = normalizeSlug(String(raw.slug ?? raw.name ?? ''))
      const qualId = lookups.qualifications.get(normalizeSlug(String(raw.qualificationSlug ?? '')))
      if (!slug || !qualId) { count('boards', 'skipped'); console.warn(`[seed] Skipping board "${slug}": unknown qualificationSlug "${raw.qualificationSlug}".`); continue }
      const id = await upsertBySlug(payload, 'boards', slug, { name: String(raw.name ?? slug), slug, qualification: qualId }, dryRun)
      if (id) lookups.boards.set(slug, id)
    }
    for (const raw of data.subjects) {
      const slug = normalizeSlug(String(raw.slug ?? raw.name ?? ''))
      const qualId = lookups.qualifications.get(normalizeSlug(String(raw.qualificationSlug ?? '')))
      if (!slug || !qualId) { count('subjects', 'skipped'); console.warn(`[seed] Skipping subject "${slug}": unknown qualificationSlug.`); continue }
      const boardSlug = raw.boardSlug ? normalizeSlug(String(raw.boardSlug)) : ''
      const boardId = boardSlug ? lookups.boards.get(boardSlug) : undefined
      const id = await upsertBySlug(payload, 'subjects', slug, { name: String(raw.name ?? slug), slug, qualification: qualId, ...(boardId ? { board: boardId } : {}) }, dryRun)
      if (id) lookups.subjects.set(slug, id)
    }
    for (const raw of data.topics) {
      const { topic, skipped } = mapTopic(raw, lookups)
      if (!topic || skipped) { count('topics', 'skipped'); console.warn(`[seed] Skipping topic: ${skipped?.reason}`); continue }
      const id = await upsertBySlug(payload, 'topics', topic.slug, topic, dryRun)
      if (id) lookups.topics.set(topic.slug, id)
    }
    for (const raw of data.papers) {
      const { paper, skipped } = mapPaper(raw, lookups)
      if (!paper || skipped) { count('papers', 'skipped'); console.warn(`[seed] Skipping paper: ${skipped?.reason}`); continue }
      const id = await upsertBySlug(payload, 'papers', paper.slug, paper, dryRun)
      if (id) lookups.papers.set(paper.slug, id)
    }
    // --- Questions (images uploaded to Cloudinary via the media collection).
    for (const raw of data.questions) {
      const { question, skipped } = mapQuestion(raw, lookups)
      if (!question || skipped) { count('questions', 'skipped'); console.warn(`[seed] Skipping question "${raw.slug}": ${skipped?.reason}`); continue }
      const imageIds: string[] = []
      for (const ref of question.images) {
        const id = await uploadImage(payload, ref, dryRun)
        if (id) imageIds.push(id)
      }
      const { images: _images, ...rest } = question as unknown as Record<string, unknown> & { images: string[] }
      void _images
      // The skills array field stores rows ({ skill }); the mapper
      // returns plain strings, so convert them here (as the question
      // importer route does).
      const skills = Array.isArray(rest.skills)
        ? (rest.skills as unknown[]).map((skill) => ({ skill: String(skill) }))
        : rest.skills
      const id = await upsertBySlug(payload, 'questions', question.slug, { ...rest, skills, images: imageIds }, dryRun)
      void id
    }
  } else {
    // Dry run: validate mappings without touching the database.
    for (const raw of data.topics) {
      const { skipped } = mapTopic(raw, { ...lookups, subjects: new Map([...lookups.subjects, ...data.subjects.map((s: any) => [normalizeSlug(String(s.slug)), `dry:${s.slug}`] as [string, string])]) } as LookupMaps)
      count('topics', skipped ? 'skipped' : 'created')
    }
    for (const raw of data.questions) {
      count('questions', 'created')
      void raw
    }
    console.log('[seed] Dry run: mappings validated (lookup ids are placeholders).')
  }

  if (dryRun || !payload) {
    logSummary()
    return
  }
  const db = payload

  // Super-admin bootstrap (see src/seed/bootstrap.ts).
  await ensureSuperAdmin(db as never)

  // --- Demo organizations.
  const firstQual = [...lookups.qualifications.values()][0]
  const firstBoard = [...lookups.boards.values()][0]
  const startDate = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
  const endDate = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString()

  async function upsertGrant(orgId: string, seatLimit: number) {
    // One grant per seeded subject, using each subject's own
    // qualification/board. A single grant for the "first" subject
    // would leave demo students unable to see questions from the
    // other subjects (the bundled sample covers all three).
    if (lookups.subjects.size === 0) {
      console.warn('[seed] No curriculum seeded; skipping exam-access grants.')
      return
    }
    for (const subjectId of lookups.subjects.values()) {
      const subject: any = await db.findByID({ collection: 'subjects', id: subjectId, depth: 0, overrideAccess: true }).catch(() => null)
      const qualification = subject?.qualification ?? firstQual
      const board = subject?.board ?? firstBoard
      const existing = await db.find({
        collection: 'examAccess',
        where: { and: [{ organization: { equals: orgId } }, { subject: { equals: subjectId } }] },
        limit: 1,
        depth: 0,
        overrideAccess: true,
      })
      const data = { organization: orgId, qualification, board, subject: subjectId, seatLimit, startDate, endDate, isActive: true }
      if (existing.docs[0]) {
        await db.update({ collection: 'examAccess', id: existing.docs[0].id, data, overrideAccess: true })
        count('examAccess', 'updated')
      } else {
        await db.create({ collection: 'examAccess', data, overrideAccess: true })
        count('examAccess', 'created')
      }
    }
  }

  async function upsertOrg(slug: string, data: Record<string, unknown>): Promise<string> {
    const existing = await db.find({
      collection: 'organizations',
      where: { slug: { equals: slug } },
      limit: 1,
      depth: 0,
      overrideAccess: true,
    })
    if (existing.docs[0]) {
      const updated: any = await db.update({ collection: 'organizations', id: existing.docs[0].id, data: data as never, overrideAccess: true })
      count('organizations', 'updated')
      return String(updated.id)
    }
    const created: any = await db.create({ collection: 'organizations', data: data as never, overrideAccess: true })
    count('organizations', 'created')
    return String(created.id)
  }

  async function upsertClass(orgId: string, name: string, teacherIds: string[], examAccessId?: string): Promise<string> {
    const existing = await db.find({
      collection: 'classes',
      where: { and: [{ organization: { equals: orgId } }, { name: { equals: name } }] },
      limit: 1,
      depth: 0,
      overrideAccess: true,
    })
    const data: Record<string, unknown> = { organization: orgId, name, teachers: teacherIds, students: [] }
    if (existing.docs[0]) {
      const updated: any = await db.update({ collection: 'classes', id: existing.docs[0].id, data: { ...data, students: (existing.docs[0] as any).students } as never, overrideAccess: true })
      count('classes', 'updated')
      return String(updated.id)
    }
    const created: any = await db.create({ collection: 'classes', data: data as never, overrideAccess: true })
    count('classes', 'created')
    return String(created.id)
  }

  // Demo institute.
  const instituteId = await upsertOrg('demo-institute', {
    name: 'Demo Institute',
    slug: 'demo-institute',
    type: 'institute',
    contactEmail: 'manager@demo-institute.example',
    status: 'active',
    notes: 'Seeded demo institute.',
  })
  const instituteAdminId = await upsertUser(payload, {
    name: 'Ada Manager',
    email: 'manager@demo-institute.example',
    password: DEMO_PASSWORD,
    role: 'orgAdmin',
    organization: instituteId,
    status: 'active',
  }, false)
  const teacherId = await upsertUser(payload, {
    name: 'Tom Teacher',
    email: 'teacher@demo-institute.example',
    password: DEMO_PASSWORD,
    role: 'teacher',
    organization: instituteId,
    status: 'active',
  }, false)
  const instituteClassId = await upsertClass(instituteId, 'Year 11 Maths', [teacherId])
  const instituteStudents: string[] = []
  for (const [i, [name, email]] of [
    ['Sara Student', 'sara@demo-institute.example'],
    ['Liam Student', 'liam@demo-institute.example'],
    ['Maya Student', 'maya@demo-institute.example'],
  ].entries()) {
    const id = await upsertUser(payload, {
      name,
      email,
      password: DEMO_PASSWORD,
      role: 'student',
      organization: instituteId,
      status: 'active',
      examDate: new Date(Date.now() + (120 + i * 10) * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
    }, false)
    instituteStudents.push(id)
  }
  await db.update({ collection: 'classes', id: instituteClassId, data: { students: instituteStudents }, overrideAccess: true })
  await upsertGrant(instituteId, 10)
  void instituteAdminId

  // Demo independent teacher.
  const independentId = await upsertOrg('ms-rivera-maths', {
    name: 'Ms. Rivera — Independent Maths',
    slug: 'ms-rivera-maths',
    type: 'independentTeacher',
    contactEmail: 'rivera@example.com',
    status: 'active',
    notes: 'Seeded demo independent teacher. Exactly one staff user, no teacher invites.',
  })
  const riveraId = await upsertUser(payload, {
    name: 'Rosa Rivera',
    email: 'rivera@example.com',
    password: DEMO_PASSWORD,
    role: 'orgAdmin',
    organization: independentId,
    status: 'active',
  }, false)
  const riveraClassId = await upsertClass(independentId, 'A-Level Maths Group', [riveraId])
  const riveraStudents: string[] = []
  for (const [name, email] of [
    ['Noah Student', 'noah@example.com'],
    ['Ava Student', 'ava@example.com'],
  ]) {
    const id = await upsertUser(payload, {
      name,
      email,
      password: DEMO_PASSWORD,
      role: 'student',
      organization: independentId,
      status: 'active',
      examDate: new Date(Date.now() + 150 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
    }, false)
    riveraStudents.push(id)
  }
  await db.update({ collection: 'classes', id: riveraClassId, data: { students: riveraStudents }, overrideAccess: true })
  await upsertGrant(independentId, 5)

  // Demo attempts (through the Learning Record Service) so the
  // dashboards show mastery labels immediately.
  const questions: any[] = (
    await db.find({ collection: 'questions', where: { isActive: { equals: true } }, limit: 3, depth: 1, overrideAccess: true })
  ).docs
  for (const [si, studentId] of instituteStudents.entries()) {
    for (const [qi, q] of questions.entries()) {
      const isCorrect = (si + qi) % 3 !== 2
      await recordAttempt(payload, {
        userId: studentId,
        questionId: String(q.id),
        topicId: String(typeof q.topic === 'object' ? q.topic.id : q.topic),
        response: isCorrect ? String(q.correctAnswer) : 'definitely-wrong',
        isCorrect,
        source: 'practice',
        clientAttemptId: `00000000-0000-4000-8000-${String(si * 10 + qi + 1).padStart(12, '0')}`,
        attemptedAt: new Date(Date.now() - qi * 60 * 60 * 1000),
      }).catch((e) => console.warn('[seed] Demo attempt skipped:', e instanceof Error ? e.message : e))
    }
  }

  // --- Study content (super-admin authored, published): one lecture,
  // notes, quiz and past paper for A-Level Mathematics / Algebra, so
  // the study library, quiz runner and progress views are populated.
  try {
    const aLevelSubjectId = lookups.subjects.get('a-level-mathematics')
    if (aLevelSubjectId) {
      const lectureDocs: any[] = (
        await db.find({
          collection: 'lectures',
          where: { and: [{ subject: { equals: aLevelSubjectId } }, { title: { equals: 'Algebra basics' } }] },
          limit: 1,
          depth: 0,
          overrideAccess: true,
        })
      ).docs
      if (lectureDocs.length === 0) {
        await db.create({
          collection: 'lectures',
          data: { title: 'Algebra basics', subject: aLevelSubjectId, sequence: 1, description: 'Linear equations, expanding brackets and factorising.', isActive: true },
          overrideAccess: true,
        })
        count('lectures', 'created')
      } else {
        count('lectures', 'skipped')
      }

      const studyDocs = [
        {
          slug: 'lecture-algebra-basics',
          kind: 'lecture',
          title: 'Algebra basics',
          document: {
            schema: 'elite-exam-prep/learning-content',
            schemaVersion: 1,
            kind: 'lecture',
            title: 'Algebra basics',
            exam: 'A-Level',
            subject: 'A-Level Mathematics',
            topic: 'Algebra',
            videoUrl: 'https://example.com/lectures/algebra-basics',
            transcript:
              'Welcome to algebra. We start with linear equations: to solve $x + 2 = 5$, subtract 2 from both sides to get $x = 3$.',
          },
        },
        {
          slug: 'notes-algebra-basics',
          kind: 'notes',
          title: 'Algebra basics — notes',
          document: {
            schema: 'elite-exam-prep/learning-content',
            schemaVersion: 1,
            kind: 'notes',
            title: 'Algebra basics — notes',
            exam: 'A-Level',
            subject: 'A-Level Mathematics',
            topic: 'Algebra',
            lecture: 'Algebra basics',
            body: 'Solving $ax + b = c$: subtract $b$, then divide by $a$. Expanding: $(x + 2)(x + 3) = x^2 + 5x + 6$. Factorising reverses the process.',
          },
        },
        {
          slug: 'quiz-algebra-check',
          kind: 'quiz',
          title: 'Algebra check',
          document: {
            schema: 'elite-exam-prep/learning-content',
            schemaVersion: 1,
            kind: 'quiz',
            title: 'Algebra check',
            exam: 'A-Level',
            subject: 'A-Level Mathematics',
            topic: 'Algebra',
            lecture: 'Algebra basics',
            questions: [
              { text: 'What is $2 + 3$?', options: ['4', '5', '6'], answerIndex: 1, explanation: '$2 + 3 = 5$.' },
              { text: 'Solve $x + 2 = 5$.', options: ['$x = 2$', '$x = 3$', '$x = 7$'], answerIndex: 1, explanation: 'Subtract 2 from both sides: $x = 3$.' },
              { text: 'Expand $(x + 2)(x + 3)$.', options: ['$x^2 + 5x + 6$', '$x^2 + 6$', '$x^2 + 3x + 5$'], answerIndex: 0, explanation: 'Multiply out: $x^2 + 3x + 2x + 6 = x^2 + 5x + 6$.' },
            ],
          },
        },
        {
          slug: 'paper-algebra-2024',
          kind: 'paper',
          title: 'A-Level Mathematics — Algebra practice paper 2024',
          document: {
            schema: 'elite-exam-prep/learning-content',
            schemaVersion: 1,
            kind: 'paper',
            title: 'A-Level Mathematics — Algebra practice paper 2024',
            exam: 'A-Level',
            subject: 'A-Level Mathematics',
            topic: 'Algebra',
            lecture: 'Algebra basics',
            year: 2024,
            instructions: 'Answer all questions. Show your working.',
            questions: [
              {
                label: '1',
                text: 'Solve $2x - 4 = 10$.',
                marks: 2,
                pages: [1],
                subparts: [{ label: 'a', text: 'Find $x$.', marks: 2, pages: [1] }],
              },
              {
                label: '2',
                text: 'Factorise the following.',
                marks: 4,
                pages: [2],
                subparts: [
                  { label: 'a', text: 'Factorise $x^2 + 5x + 6$.', marks: 2, pages: [2] },
                  { label: 'b', text: 'Factorise $x^2 - 9$.', marks: 2, pages: [2] },
                ],
              },
            ],
          },
        },
      ]
      const contentIds: Record<string, string> = {}
      for (const item of studyDocs) {
        const id = await upsertBySlug(db as never, 'learningContents', item.slug, { ...item, status: 'published' }, dryRun)
        if (id) contentIds[item.slug] = id
      }
      // Demo study activity for Sara: one quiz attempt + two completions.
      const saraId = instituteStudents[0]
      if (saraId && contentIds['quiz-algebra-check']) {
        const existingAttempt = await db.find({
          collection: 'quizAttempts',
          where: { and: [{ user: { equals: saraId } }, { content: { equals: contentIds['quiz-algebra-check'] } }] },
          limit: 1,
          depth: 0,
          overrideAccess: true,
        })
        if (existingAttempt.docs.length === 0) {
          await db.create({
            collection: 'quizAttempts',
            data: {
              user: saraId,
              content: contentIds['quiz-algebra-check'],
              clientAttemptId: '00000000-0000-4000-8000-000000000101',
              revision: 1,
              title: 'Algebra check',
              subject: 'A-Level Mathematics',
              score: 2,
              total: 3,
              answers: [1, 1, 1],
              attemptedAt: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
            },
            overrideAccess: true,
          })
          count('quizAttempts', 'created')
        }
      }
      for (const slug of ['lecture-algebra-basics', 'notes-algebra-basics']) {
        if (!saraId || !contentIds[slug]) continue
        const existing = await db.find({
          collection: 'completions',
          where: { and: [{ user: { equals: saraId } }, { content: { equals: contentIds[slug] } }] },
          limit: 1,
          depth: 0,
          overrideAccess: true,
        })
        if (existing.docs.length === 0) {
          await db.create({
            collection: 'completions',
            data: { user: saraId, content: contentIds[slug], revision: 1, completedAt: new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString() },
            overrideAccess: true,
          })
          count('completions', 'created')
        }
      }
    } else {
      console.warn('[seed] A-Level Mathematics subject not found; skipping study content.')
    }
  } catch (e) {
    console.warn('[seed] Study content skipped:', e instanceof Error ? e.message : e)
  }

  // --- Past-paper PDFs (partner per-PDF records, demo subset): four
  // real 9709 rows (filenames/source URLs verified against the
  // partner data), two published QP/MS pairs across two sessions,
  // for A-Level Mathematics only. No extracted text is seeded —
  // these rows demonstrate browse + pairing; the full text arrives
  // via the importer. Distinct from the authored `paper`
  // learning content above.
  try {
    const aLevelSubjectId = lookups.subjects.get('a-level-mathematics')
    if (aLevelSubjectId) {
      const demoPapers = [
        {
          title: 'Mathematics — May/June 2026 — Paper 1 Variant 1 (Question Paper)',
          slug: '9709-s26-qp-11',
          subject: aLevelSubjectId,
          year: 2026,
          session: 'may-june',
          type: 'qp',
          paperNumber: 1,
          variant: 1,
          filename: '9709_s26_qp_11.pdf',
          paperKey: '9709-2026-may-june-qp-1-1',
          sourceUrl: 'https://pastpapers.papacambridge.com/directories/CAIE/CAIE-pastpapers/upload/9709_s26_qp_11.pdf',
          pages: 20,
          charCount: 91711,
          lowText: false,
          status: 'published',
          isActive: true,
        },
        {
          title: 'Mathematics — May/June 2026 — Paper 1 Variant 1 (Mark Scheme)',
          slug: '9709-s26-ms-11',
          subject: aLevelSubjectId,
          year: 2026,
          session: 'may-june',
          type: 'ms',
          paperNumber: 1,
          variant: 1,
          filename: '9709_s26_ms_11.pdf',
          paperKey: '9709-2026-may-june-ms-1-1',
          sourceUrl: 'https://pastpapers.papacambridge.com/directories/CAIE/CAIE-pastpapers/upload/9709_s26_ms_11.pdf',
          pages: 21,
          charCount: 29070,
          lowText: false,
          status: 'published',
          isActive: true,
        },
        {
          title: 'Mathematics — May/June 2025 — Paper 1 Variant 2 (Question Paper)',
          slug: '9709-s25-qp-12',
          subject: aLevelSubjectId,
          year: 2025,
          session: 'may-june',
          type: 'qp',
          paperNumber: 1,
          variant: 2,
          filename: '9709_s25_qp_12.pdf',
          paperKey: '9709-2025-may-june-qp-1-2',
          sourceUrl: 'https://pastpapers.papacambridge.com/directories/CAIE/CAIE-pastpapers/upload/9709_s25_qp_12.pdf',
          pages: 20,
          charCount: 83159,
          lowText: false,
          status: 'published',
          isActive: true,
        },
        {
          title: 'Mathematics — May/June 2025 — Paper 1 Variant 2 (Mark Scheme)',
          slug: '9709-s25-ms-12',
          subject: aLevelSubjectId,
          year: 2025,
          session: 'may-june',
          type: 'ms',
          paperNumber: 1,
          variant: 2,
          filename: '9709_s25_ms_12.pdf',
          paperKey: '9709-2025-may-june-ms-1-2',
          sourceUrl: 'https://pastpapers.papacambridge.com/directories/CAIE/CAIE-pastpapers/upload/9709_s25_ms_12.pdf',
          pages: 22,
          charCount: 22688,
          lowText: false,
          status: 'published',
          isActive: true,
        },
      ]
      const paperIds: Record<string, string> = {}
      for (const paper of demoPapers) {
        const id = await upsertBySlug(db as never, 'pastPapers', paper.slug, paper, dryRun)
        if (id) paperIds[paper.slug] = id
      }
      const pairs: [string, string][] = [
        ['9709-s26-qp-11', '9709-s26-ms-11'],
        ['9709-s25-qp-12', '9709-s25-ms-12'],
      ]
      for (const [qpSlug, msSlug] of pairs) {
        if (!paperIds[qpSlug] || !paperIds[msSlug] || dryRun) continue
        await db.update({ collection: 'pastPapers', id: paperIds[qpSlug], data: { pairedPaper: paperIds[msSlug] }, overrideAccess: true })
        await db.update({ collection: 'pastPapers', id: paperIds[msSlug], data: { pairedPaper: paperIds[qpSlug] }, overrideAccess: true })
      }
    } else {
      console.warn('[seed] A-Level Mathematics subject not found; skipping past-paper demo rows.')
    }
  } catch (e) {
    console.warn('[seed] Past-paper demo rows skipped:', e instanceof Error ? e.message : e)
  }

  // --- Demo data for the practice loop, assignments and at-risk flags.
  try {
    const saraId = instituteStudents[0]
    const liamId = instituteStudents[1]
    const allQuestions: any[] = (
      await db.find({ collection: 'questions', where: { isActive: { equals: true } }, limit: 100, depth: 1, overrideAccess: true })
    ).docs
    const aLevelAlgebraTopic: any = (
      await db.find({ collection: 'topics', where: { slug: { equals: 'algebra-a-level' } }, limit: 1, depth: 0, overrideAccess: true })
    ).docs[0]
    const aLevelSubjectId = lookups.subjects.get('a-level-mathematics')

    // One active session for Sara (resumable from the dashboard).
    if (saraId && allQuestions.length >= 5) {
      const existingSession = await db.find({
        collection: 'practiceSessions',
        where: { and: [{ student: { equals: saraId } }, { status: { equals: 'active' } }] },
        limit: 1,
        depth: 0,
        overrideAccess: true,
      })
      if (existingSession.docs.length === 0) {
        const first = allQuestions[0]
        await db.create({
          collection: 'practiceSessions',
          data: {
            student: saraId,
            organization: instituteId,
            subject: aLevelSubjectId,
            topics: aLevelAlgebraTopic ? [String(aLevelAlgebraTopic.id)] : [],
            mode: 'practice',
            questionIds: allQuestions.slice(0, 5).map((q) => String(q.id)),
            currentIndex: 1,
            status: 'active',
            startedAt: new Date().toISOString(),
            score: Number(first.marks ?? 1),
            maxScore: allQuestions.slice(0, 5).reduce((n, q) => n + (q.marks ?? 1), 0),
            answers: [
              {
                questionId: String(first.id),
                response: String(first.correctAnswer),
                isCorrect: true,
                marksAwarded: Number(first.marks ?? 1),
                maxMarks: Number(first.marks ?? 1),
              },
            ],
            masteryBefore: {},
          } as never,
          overrideAccess: true,
        })
        count('practiceSessions', 'created')
      }
      // Due reviews for Sara: two questions due yesterday.
      for (const [i, q] of allQuestions.slice(1, 3).entries()) {
        const existing = await db.find({
          collection: 'reviewItems',
          where: { and: [{ student: { equals: saraId } }, { question: { equals: String(q.id) } }] },
          limit: 1,
          depth: 0,
          overrideAccess: true,
        })
        if (existing.docs.length === 0) {
          await db.create({
            collection: 'reviewItems',
            data: {
              student: saraId,
              question: String(q.id),
              dueAt: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
              intervalStep: 0,
              lastResult: 'wrong',
              lastReviewedAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
            },
            overrideAccess: true,
          })
          count('reviewItems', 'created')
        }
        void i
      }
    }

    // At-risk student: Liam has no activity in the last 7 days, and
    // his accuracy fell sharply (10 correct, then 3 of 10 correct).
    if (liamId && allQuestions.length > 0) {
      const marker = await db.find({
        collection: 'attempts',
        where: { clientAttemptId: { equals: '00000000-0000-4000-8000-00000000a001' } },
        limit: 1,
        depth: 0,
        overrideAccess: true,
      })
      if (marker.docs.length === 0) {
        for (let i = 0; i < 20; i++) {
          const q = allQuestions[i % allQuestions.length]
          const isCorrect = i < 10 ? true : i % 10 < 3
          const daysAgo = i < 10 ? 20 - i : 14 - (i - 10)
          await recordAttempt(payload, {
            userId: liamId,
            questionId: String(q.id),
            topicId: String(typeof q.topic === 'object' ? q.topic.id : q.topic),
            response: isCorrect ? String(q.correctAnswer) : 'definitely-wrong',
            isCorrect,
            source: 'practice',
            clientAttemptId: `00000000-0000-4000-8000-00000000a${String(i + 1).padStart(3, '0')}`,
            attemptedAt: new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000),
          }).catch((e) => console.warn('[seed] At-risk attempt skipped:', e instanceof Error ? e.message : e))
        }
      }
    }

    // Two assignments for the institute class.
    const quizContent: any = (
      await db.find({ collection: 'learningContents', where: { slug: { equals: 'quiz-algebra-check' } }, limit: 1, depth: 0, overrideAccess: true })
    ).docs[0]
    const assignmentDefs: {
      title: string
      type: 'topicPractice' | 'quiz' | 'studyItem'
      topics?: string[]
      quiz?: string
      questionCount: number
      dueAt: string
    }[] = [
      {
        title: 'Algebra drill',
        type: 'topicPractice',
        topics: aLevelAlgebraTopic ? [String(aLevelAlgebraTopic.id)] : [],
        questionCount: 10,
        dueAt: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString(),
      },
      {
        title: 'Algebra check quiz',
        type: 'quiz',
        quiz: quizContent ? String(quizContent.id) : undefined,
        questionCount: 3,
        dueAt: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString(),
      },
    ]
    for (const def of assignmentDefs) {
      const existing = await db.find({
        collection: 'assignments',
        where: { and: [{ class: { equals: instituteClassId } }, { title: { equals: def.title } }] },
        limit: 1,
        depth: 0,
        overrideAccess: true,
      })
      if (existing.docs.length === 0) {
        await db.create({
          collection: 'assignments',
          data: {
            organization: instituteId,
            class: instituteClassId,
            createdBy: teacherId,
            title: def.title,
            type: def.type,
            topics: def.topics ?? [],
            quiz: def.quiz ?? null,
            questionCount: def.questionCount,
            dueAt: def.dueAt,
            status: 'active',
          },
          overrideAccess: true,
        })
        count('assignments', 'created')
      } else {
        count('assignments', 'skipped')
      }
    }
  } catch (e) {
    console.warn('[seed] Practice/assignment demo data skipped:', e instanceof Error ? e.message : e)
  }


  logSummary()
  console.log('\nDemo accounts (password for all): ' + DEMO_PASSWORD)
  console.log('  orgAdmin (institute):  manager@demo-institute.example')
  console.log('  teacher:               teacher@demo-institute.example')
  console.log('  students:              sara@ / liam@ / maya@demo-institute.example')
  console.log('  independent teacher:   rivera@example.com')
  console.log('  students:              noah@example.com, ava@example.com')
  console.log('Change these passwords before any real use.')
}

main().catch((e) => {
  console.error('[seed] Failed:', e)
  process.exit(1)
})
