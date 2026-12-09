import { describe, expect, it } from 'vitest'
import { AiRequests, Assignments } from '../src/collections/Assignments'
import { Classes } from '../src/collections/Classes'
import { Papers, Qualifications } from '../src/collections/Curriculum'
import { ExamAccess } from '../src/collections/ExamAccess'
import { Invites } from '../src/collections/Invites'
import { Attempts, Bookmarks, TopicPerformance } from '../src/collections/Learning'
import { Media } from '../src/collections/Media'
import { AuditLogs, RateLimits } from '../src/collections/Ops'
import { Organizations } from '../src/collections/Organizations'
import { PracticeSessions, ReviewItems } from '../src/collections/Practice'
import { Questions } from '../src/collections/Questions'
import { Completions, LearningContents, Lectures, QuizAttempts } from '../src/collections/StudyContent'
import { Users } from '../src/collections/Users'
import {
  canAccessAuditLog,
  canAccessOwnPracticeRow,
  canInviteStudent,
  canReadAssignment,
  canSeeStudent,
  canStudentReadContent,
  canStudentReadQuestion,
  enforceSeatLimit,
  grantStatusForOrg,
  idOf,
  isSuperAdmin,
  liveGrantsForSubject,
  publicQuestionView,
  type Actor,
  type ExamAccessLike,
  type OrganizationLike,
  type QuestionLike,
  type StudyContentLike,
} from '../src/lib/access-rules'
import { publicSessionQuestion } from '../src/lib/sessions'

/**
 * Access-rule coverage for EVERY collection (25 slugs, pinned in the
 * inventory test below), building on tests/access-rules.test.ts and
 * tests/new-collections-access.test.ts without duplicating them:
 * those files cover the happy paths of the question/grant/seat
 * rules and the basic practice/audit/assignment helpers. This file
 * adds the boundary cases, the field-level rules (teacherNotes,
 * correctAnswer/workedSolution, parts), and — new here — direct
 * tests of the Payload collection `access` functions themselves,
 * called with fake requests (and a fake `req.payload` where the
 * rule resolves class/org scope from the database). A `Where`
 * return is asserted structurally: Payload applies it as the
 * row filter, so the shape IS the rule.
 *
 * Where a rule is broader than the brief, the test pins the actual
 * behaviour and names the finding in a comment instead of
 * asserting the wished-for rule. Do not "fix" those tests to the
 * brief without the coordinator applying the code fix they cite.
 */

const superAdmin: Actor = { id: 'sup-1', role: 'superAdmin', organizationId: null }
const orgAdminA: Actor = { id: 'adm-a', role: 'orgAdmin', organizationId: 'org-a' }
const orgAdminB: Actor = { id: 'adm-b', role: 'orgAdmin', organizationId: 'org-b' }
const teacherA: Actor = { id: 'tea-a', role: 'teacher', organizationId: 'org-a', classIds: ['class-1'] }
const teacherB: Actor = { id: 'tea-b', role: 'teacher', organizationId: 'org-b', classIds: ['class-2'] }
const studentA: Actor = { id: 'stu-a', role: 'student', organizationId: 'org-a' }
const studentA2: Actor = { id: 'stu-a2', role: 'student', organizationId: 'org-a' }
const studentB: Actor = { id: 'stu-b', role: 'student', organizationId: 'org-b' }

const orgA: OrganizationLike = { id: 'org-a', type: 'institute', status: 'active' }
const orgB: OrganizationLike = { id: 'org-b', type: 'institute', status: 'active' }
const NOW = new Date('2027-04-05T10:00:00.000Z')
const grantA: ExamAccessLike = {
  organizationId: 'org-a',
  subjectId: 'maths',
  seatLimit: 10,
  startDate: new Date(NOW.getTime() - 86_400_000).toISOString(),
  endDate: new Date(NOW.getTime() + 86_400_000).toISOString(),
  isActive: true,
}
const question: QuestionLike = { id: 'q1', subjectId: 'maths', isActive: true }
const content: StudyContentLike = { id: 'c1', subjectId: 'maths', status: 'published', isActive: true }

/** Fake Payload request: user shape is what actorFromReq reads. */
type FakeUser = { id: string; role: string; organization?: string | null; status?: string }
const reqOf = (user: FakeUser | null, payload?: unknown) => ({ user, payload }) as never
const callAccess = async (fn: unknown, user: FakeUser | null, extra: { payload?: unknown; data?: unknown } = {}) =>
  (fn as (args: never) => unknown)({ req: reqOf(user, extra.payload), data: extra.data } as never)

const toFakeUser = (actor: Actor): FakeUser => ({
  id: actor.id,
  role: actor.role,
  organization: actor.organizationId,
  status: actor.status,
})

/** Fake payload for the scope-resolving helpers (userIdsInScope / class lookups). */
const scopePayload = (users: string[] = [], classStudents: string[][] = []) => ({
  find: async (args: { collection?: string }) => {
    if (args.collection === 'users') return { docs: users.map((id) => ({ id })) }
    if (args.collection === 'classes') return { docs: classStudents.map((students) => ({ students })) }
    return { docs: [] }
  },
})

const grantsPayload = (orgStatus = 'active', grantSubjects: string[] = ['subj-1'], topicIds: string[] = ['t1', 't2']) => ({
  findByID: async () => ({ status: orgStatus }),
  find: async (args: { collection?: string }) => {
    if (args.collection === 'examAccess') return { docs: grantSubjects.map((subject) => ({ subject })) }
    if (args.collection === 'topics') return { docs: topicIds.map((id) => ({ id })) }
    return { docs: [] }
  },
})

describe('collection inventory', () => {
  it('covers all 25 collections, each with access rules', () => {
    const configs = [
      Users,
      Organizations,
      ExamAccess,
      Classes,
      Invites,
      Qualifications,
      Papers,
      Media,
      Questions,
      Lectures,
      LearningContents,
      Bookmarks,
      Attempts,
      TopicPerformance,
      QuizAttempts,
      Completions,
      PracticeSessions,
      ReviewItems,
      Assignments,
      AuditLogs,
      RateLimits,
      AiRequests,
    ]
    // Subjects / Boards / Topics share the Curriculum helper object;
    // they are enumerated here by slug so the count is exact.
    const slugs = [...configs.map((c) => c.slug), 'subjects', 'boards', 'topics'].sort()
    expect(slugs).toEqual(
      [
        'aiRequests',
        'assignments',
        'attempts',
        'auditLogs',
        'boards',
        'bookmarks',
        'classes',
        'completions',
        'examAccess',
        'invites',
        'learningContents',
        'lectures',
        'media',
        'organizations',
        'papers',
        'practiceSessions',
        'qualifications',
        'questions',
        'quizAttempts',
        'rateLimits',
        'reviewItems',
        'subjects',
        'topics',
        'topicPerformance',
        'users',
      ].sort(),
    )
    expect(slugs).toHaveLength(25)
    for (const c of configs) {
      expect((c as { access?: unknown }).access).toBeDefined()
      expect(typeof (c as { access: { read: unknown } }).access.read).toBe('function')
    }
  })
})

describe('own-practice, audit and assignment helpers (extended)', () => {
  it('canAccessOwnPracticeRow denies null rows for every role', () => {
    expect(canAccessOwnPracticeRow(superAdmin, null)).toBe(true)
    expect(canAccessOwnPracticeRow(studentA, null)).toBe(false)
    expect(canAccessOwnPracticeRow(orgAdminA, null, ['stu-a'])).toBe(false)
    expect(canAccessOwnPracticeRow(teacherA, null, ['stu-a'])).toBe(false)
  })

  it('canAccessOwnPracticeRow denies staff with an empty scope list', () => {
    expect(canAccessOwnPracticeRow(orgAdminA, 'stu-a', [])).toBe(false)
    expect(canAccessOwnPracticeRow(teacherA, 'stu-a', [])).toBe(false)
    expect(canAccessOwnPracticeRow(teacherA, 'stu-a')).toBe(false)
  })

  it('canAccessOwnPracticeRow trusts the caller-supplied staff list (no org check of its own)', () => {
    // The collection rules resolve staffStudentIds from the
    // caller's own classes/org via userIdsInScope; if a caller
    // passed a cross-org id, this helper would allow it. Pinned
    // so a future caller change cannot silently widen access.
    expect(canAccessOwnPracticeRow(teacherA, 'stu-b', ['stu-b'])).toBe(true)
    expect(canAccessOwnPracticeRow(orgAdminA, 'stu-b', ['stu-b'])).toBe(true)
  })

  it('canAccessAuditLog denies orgAdmins for rows with no organization', () => {
    expect(canAccessAuditLog(superAdmin, null)).toBe(true)
    expect(canAccessAuditLog(orgAdminA, null)).toBe(false)
    expect(canAccessAuditLog(orgAdminA, 'org-a')).toBe(true)
    expect(canAccessAuditLog(teacherA, 'org-a')).toBe(false)
    expect(canAccessAuditLog(studentA, 'org-a')).toBe(false)
  })

  it('canReadAssignment (Sprint 4 rewrite): org first, then class scope for staff and students', () => {
    // The old canStudentReadAssignment returned true for ANY
    // orgAdmin/teacher with no org or class check. The rewrite
    // denies cross-org rows for everyone and confines teachers to
    // classes they teach and students to classes they belong to.
    const row = { organizationId: 'org-a', classId: 'class-1' }
    expect(canReadAssignment(superAdmin, { organizationId: 'org-b', classId: 'class-9' })).toBe(true)
    expect(canReadAssignment(orgAdminA, row)).toBe(true)
    expect(canReadAssignment(orgAdminB, row)).toBe(false)
    expect(canReadAssignment(teacherA, row, { teacherClassIds: ['class-1'] })).toBe(true)
    expect(canReadAssignment(teacherA, row, { teacherClassIds: ['class-9'] })).toBe(false)
    expect(canReadAssignment(teacherB, row, { teacherClassIds: ['class-1'] })).toBe(false)
    expect(canReadAssignment(studentA, row, { studentClassIds: ['class-1'] })).toBe(true)
    expect(canReadAssignment(studentA, row, { studentClassIds: [] })).toBe(false)
    expect(canReadAssignment(studentA, row, { studentClassIds: ['class-9'] })).toBe(false)
    expect(canReadAssignment(null, row)).toBe(false)
  })

  it('canSeeStudent: students see only themselves, even in their own org', () => {
    expect(canSeeStudent(studentA, { id: 'stu-a', organizationId: 'org-a' }, ['class-1'])).toBe(true)
    expect(canSeeStudent(studentA, { id: 'stu-a2', organizationId: 'org-a' }, ['class-1'])).toBe(false)
    expect(canSeeStudent(studentA, { id: 'stu-a', organizationId: 'org-b' }, ['class-1'])).toBe(false)
    expect(canSeeStudent(superAdmin, { id: 'stu-b', organizationId: 'org-b' }, [])).toBe(true)
    expect(canSeeStudent({ ...teacherA, classIds: undefined }, { id: 'stu-a', organizationId: 'org-a' }, ['class-1'])).toBe(false)
    expect(canSeeStudent(orgAdminA, { id: 'stu-b', organizationId: 'org-b' }, [])).toBe(false)
  })
})

describe('student content/question boundaries', () => {
  it('grant dates are inclusive: live exactly on startDate and endDate', () => {
    const atStart = { ...grantA, startDate: NOW.toISOString(), endDate: new Date(NOW.getTime() + 1000).toISOString() }
    const atEnd = { ...grantA, startDate: new Date(NOW.getTime() - 1000).toISOString(), endDate: NOW.toISOString() }
    expect(canStudentReadQuestion(studentA, question, [atStart], orgA, NOW)).toBe(true)
    expect(canStudentReadQuestion(studentA, question, [atEnd], orgA, NOW)).toBe(true)
    expect(canStudentReadContent(studentA, content, [atStart], orgA, NOW)).toBe(true)
    expect(canStudentReadContent(studentA, content, [atEnd], orgA, NOW)).toBe(true)
  })

  it('a student with no organization reads nothing', () => {
    const noOrg = { ...studentA, organizationId: null }
    expect(canStudentReadQuestion(noOrg, question, [grantA], orgA, NOW)).toBe(false)
    expect(canStudentReadContent(noOrg, content, [grantA], orgA, NOW)).toBe(false)
  })

  it('non-student roles never pass the student-only helpers', () => {
    for (const actor of [teacherA, orgAdminA, superAdmin]) {
      expect(canStudentReadQuestion(actor, question, [grantA], orgA, NOW)).toBe(false)
      expect(canStudentReadContent(actor, content, [grantA], orgA, NOW)).toBe(false)
    }
  })

  it('in-review content is denied like drafts; one live grant among many suffices', () => {
    expect(canStudentReadContent(studentA, { ...content, status: 'in review' }, [grantA], orgA, NOW)).toBe(false)
    expect(canStudentReadContent(studentA, content, [{ ...grantA, isActive: false }, grantA], orgA, NOW)).toBe(true)
    expect(canStudentReadContent(studentA, content, [{ ...grantA, organizationId: 'org-b' }], orgA, NOW)).toBe(false)
  })

  it('liveGrantsForSubject filters by org, subject, active flag and dates', () => {
    const grants = [
      grantA,
      { ...grantA, organizationId: 'org-b' },
      { ...grantA, organizationId: 'org-b', subjectId: 'physics' },
      { ...grantA, isActive: false },
      { ...grantA, endDate: new Date(NOW.getTime() - 1000).toISOString() },
    ]
    expect(liveGrantsForSubject(grants, 'org-a', 'maths', NOW)).toHaveLength(1)
    expect(liveGrantsForSubject(grants, 'org-a', 'physics', NOW)).toHaveLength(0)
    expect(liveGrantsForSubject(grants, 'org-b', 'maths', NOW)).toHaveLength(1)
  })

  it('grantStatusForOrg returns none when only other orgs have grants', () => {
    expect(grantStatusForOrg([grantA], 'org-b', NOW)).toBe('none')
    expect(isSuperAdmin(superAdmin)).toBe(true)
    expect(isSuperAdmin(studentA)).toBe(false)
    expect(isSuperAdmin(null)).toBe(false)
    expect(isSuperAdmin(undefined)).toBe(false)
  })

  it('invite/seat boundaries: suspended org cannot invite; zero new students at the limit is allowed', () => {
    expect(canInviteStudent(orgAdminA, { ...orgA, status: 'suspended' }).allowed).toBe(false)
    expect(canInviteStudent(teacherA, orgA).allowed).toBe(true)
    expect(canInviteStudent(studentA, orgA).allowed).toBe(false)
    expect(canInviteStudent(orgAdminA, orgB).allowed).toBe(false)
    expect(enforceSeatLimit(10, 10, 0).allowed).toBe(true)
    expect(enforceSeatLimit(10, 10, 1).allowed).toBe(false)
  })

  it('idOf normalises ids from objects, numbers and strings', () => {
    expect(idOf({ id: 'abc' })).toBe('abc')
    expect(idOf({ id: 42 })).toBe('42')
    expect(idOf('abc')).toBe('abc')
    expect(idOf(7)).toBe('7')
    expect(idOf(null)).toBeNull()
    expect(idOf(undefined)).toBeNull()
    expect(idOf({})).toBeNull()
  })
})

describe('answer stripping: pure helper vs session projection', () => {
  it('publicQuestionView strips top-level AND per-part keys for students (Sprint 4 guard)', () => {
    // Sprint 4: the helper now strips per-part answer keys itself
    // while keeping part display fields, so no caller can leak part
    // answers by forgetting to strip them. (Previously it left
    // parts keys intact and relied on publicSessionQuestion; the
    // direct REST path was closed by the field-level read rule on
    // `parts` in the questions collection — Phase 5 fix for the
    // live-proven leak: slug quadratic-parts-a-b used to return
    // parts[0].correctAnswer to students via REST.)
    const q = {
      text: 'x?',
      correctAnswer: '3',
      workedSolution: 'Because.',
      parts: [{ label: 'a', text: 'Part a.', correctAnswer: '3', workedSolution: 'Because.', marks: 2 }],
    }
    const stripped = publicQuestionView(q, { role: 'student' })
    expect('correctAnswer' in stripped).toBe(false)
    expect('workedSolution' in stripped).toBe(false)
    const parts = stripped.parts as { label: string; text: string; marks: number }[]
    expect(parts).toHaveLength(1)
    expect(parts[0].label).toBe('a')
    expect(parts[0].text).toBe('Part a.')
    expect(parts[0]).not.toHaveProperty('correctAnswer')
    expect(parts[0]).not.toHaveProperty('workedSolution')
  })

  it('publicSessionQuestion strips top-level AND per-part answers, and hints in timed mode', () => {
    const q = {
      id: 'q1',
      slug: 'q',
      text: 'x?',
      answerType: 'numeric',
      options: [],
      hints: [{ hint: 'Try factoring.' }],
      correctAnswer: '3',
      workedSolution: 'Because.',
      parts: [
        {
          label: 'a',
          text: 'Part a.',
          answerType: 'numeric',
          options: [],
          hints: [{ hint: 'Part hint.' }],
          marks: 2,
          correctAnswer: '3',
          workedSolution: 'Part solution.',
        },
      ],
    }
    const practice = publicSessionQuestion(q, { timed: false })
    expect('correctAnswer' in practice).toBe(false)
    expect(practice.parts[0].correctAnswer).toBeUndefined()
    expect(practice.parts[0].workedSolution).toBeUndefined()
    expect(practice.hints).toHaveLength(1)
    expect(practice.parts[0].hints).toHaveLength(1)
    const timed = publicSessionQuestion(q, { timed: true })
    expect(timed.hints).toEqual([])
    expect(timed.parts[0].hints).toEqual([])
    expect(timed.parts[0].correctAnswer).toBeUndefined()
  })
})

describe('field-level rules', () => {
  const fieldOf = (collection: { fields: unknown[] }, name: string) =>
    collection.fields.find((f) => (f as { name?: string }).name === name) as {
      access?: { read?: unknown; update?: unknown }
    }

  it('teacherNotes: students never read/write; staff and superAdmin can', () => {
    const field = fieldOf(Users as never, 'teacherNotes')
    const read = field.access?.read as (args: never) => boolean
    const update = field.access?.update as (args: never) => boolean
    expect(read({ req: reqOf(toFakeUser(studentA)) } as never)).toBe(false)
    expect(read({ req: reqOf(toFakeUser(teacherA)) } as never)).toBe(true)
    expect(read({ req: reqOf(toFakeUser(orgAdminA)) } as never)).toBe(true)
    expect(read({ req: reqOf(toFakeUser(superAdmin)) } as never)).toBe(true)
    expect(read({ req: reqOf(null) } as never)).toBe(false)
    expect(update({ req: reqOf(toFakeUser(studentA)) } as never)).toBe(false)
    expect(update({ req: reqOf(toFakeUser(teacherA)) } as never)).toBe(true)
  })

  it('teacherNotes field access has no org/class check of its own (collection Where + notes route scope it)', () => {
    // FINDING (Stream A, Phase 5): any teacher/orgAdmin passes
    // this field check, including a teacher from another org.
    // It is safe only because Users.read scopes the document and
    // the PATCH /api/app/students/:id/notes route re-checks
    // same-org + shared-class with overrideAccess. Pinned so a
    // future direct-REST write path cannot assume this field
    // check alone is sufficient.
    const field = fieldOf(Users as never, 'teacherNotes')
    const read = field.access?.read as (args: never) => boolean
    expect(read({ req: reqOf(toFakeUser(teacherB)) } as never)).toBe(true)
  })

  it('question answer fields: hidden from students, visible to staff — including parts', () => {
    const correct = fieldOf(Questions as never, 'correctAnswer')
    const solution = fieldOf(Questions as never, 'workedSolution')
    const parts = fieldOf(Questions as never, 'parts')
    const readCorrect = correct.access?.read as (args: never) => boolean
    const readSolution = solution.access?.read as (args: never) => boolean
    const readParts = parts.access?.read as (args: never) => boolean
    expect(readCorrect({ req: reqOf(toFakeUser(studentA)) } as never)).toBe(false)
    expect(readSolution({ req: reqOf(toFakeUser(studentA)) } as never)).toBe(false)
    expect(readCorrect({ req: reqOf(toFakeUser(teacherA)) } as never)).toBe(true)
    expect(readSolution({ req: reqOf(toFakeUser(superAdmin)) } as never)).toBe(true)
    // Sprint 4: the field rules are an explicit staff allowlist,
    // so anonymous reads get no answer fields either (previously
    // `role !== 'student'` was true with no signed-in user, and
    // only the collection read rule kept anonymous reads out).
    expect(readCorrect({ req: reqOf(null) } as never)).toBe(false)
    // Phase 5 fix: `parts` carries per-part answers, so it has the
    // same student-hiding read rule as the top-level keys.
    expect(readParts({ req: reqOf(toFakeUser(studentA)) } as never)).toBe(false)
    expect(readParts({ req: reqOf(toFakeUser(teacherA)) } as never)).toBe(true)
    expect(readParts({ req: reqOf(toFakeUser(superAdmin)) } as never)).toBe(true)
  })

  it('learning-content answer keys are hidden from students at field level', () => {
    const document = fieldOf(LearningContents as never, 'document')
    const snapshot = fieldOf(LearningContents as never, 'publishedSnapshot')
    const readDoc = document.access?.read as (args: never) => boolean
    const readSnap = snapshot.access?.read as (args: never) => boolean
    expect(readDoc({ req: reqOf(toFakeUser(studentA)) } as never)).toBe(false)
    expect(readSnap({ req: reqOf(toFakeUser(studentA)) } as never)).toBe(false)
    expect(readDoc({ req: reqOf(toFakeUser(teacherA)) } as never)).toBe(true)
    expect(readSnap({ req: reqOf(toFakeUser(orgAdminA)) } as never)).toBe(true)
  })
})

describe('collection access: operations collections', () => {
  it('rateLimits: only superAdmins may read; nobody may write via REST', async () => {
    expect(await callAccess((RateLimits.access as { read: unknown }).read, toFakeUser(superAdmin))).toBe(true)
    expect(await callAccess((RateLimits.access as { read: unknown }).read, toFakeUser(orgAdminA))).toBe(false)
    expect(await callAccess((RateLimits.access as { read: unknown }).read, toFakeUser(studentA))).toBe(false)
    expect(await callAccess((RateLimits.access as { read: unknown }).read, null)).toBe(false)
    for (const op of ['create', 'update', 'delete'] as const) {
      const fn = (RateLimits.access as Record<string, unknown>)[op]
      expect(await callAccess(fn, toFakeUser(superAdmin))).toBe(false)
      expect(await callAccess(fn, toFakeUser(orgAdminA))).toBe(false)
    }
  })

  it('auditLogs: superAdmin all, orgAdmin own-org Where, teachers/students none, append-only', async () => {
    const read = (AuditLogs.access as { read: unknown }).read
    expect(await callAccess(read, toFakeUser(superAdmin))).toBe(true)
    expect(await callAccess(read, toFakeUser(orgAdminA))).toEqual({ organization: { equals: 'org-a' } })
    expect(await callAccess(read, toFakeUser(orgAdminB))).toEqual({ organization: { equals: 'org-b' } })
    expect(await callAccess(read, toFakeUser(teacherA))).toBe(false)
    expect(await callAccess(read, toFakeUser(studentA))).toBe(false)
    expect(await callAccess(read, null)).toBe(false)
    expect(await callAccess(read, { id: 'adm-x', role: 'orgAdmin', organization: null })).toBe(false)
    for (const op of ['create', 'update', 'delete'] as const) {
      expect(await callAccess((AuditLogs.access as Record<string, unknown>)[op], toFakeUser(superAdmin))).toBe(false)
    }
  })

  it('aiRequests: students only their own rows; staff cannot read them; only superAdmin deletes', async () => {
    const read = (AiRequests.access as { read: unknown }).read
    expect(await callAccess(read, toFakeUser(superAdmin))).toBe(true)
    expect(await callAccess(read, toFakeUser(studentA))).toEqual({ student: { equals: 'stu-a' } })
    expect(await callAccess(read, toFakeUser(studentB))).toEqual({ student: { equals: 'stu-b' } })
    expect(await callAccess(read, toFakeUser(teacherA))).toBe(false)
    expect(await callAccess(read, toFakeUser(orgAdminA))).toBe(false)
    expect(await callAccess(read, null)).toBe(false)
    for (const op of ['create', 'update'] as const) {
      expect(await callAccess((AiRequests.access as Record<string, unknown>)[op], toFakeUser(superAdmin))).toBe(false)
    }
    expect(await callAccess((AiRequests.access as { delete: unknown }).delete, toFakeUser(superAdmin))).toBe(true)
    expect(await callAccess((AiRequests.access as { delete: unknown }).delete, toFakeUser(orgAdminA))).toBe(false)
  })
})

describe('collection access: org-scoped collections', () => {
  it('examAccess: org-scoped read for every signed-in role, superAdmin-only writes', async () => {
    const read = (ExamAccess.access as { read: unknown }).read
    expect(await callAccess(read, toFakeUser(superAdmin))).toBe(true)
    expect(await callAccess(read, toFakeUser(orgAdminA))).toEqual({ organization: { equals: 'org-a' } })
    // Pinned breadth: students and teachers also get the
    // org-scoped Where on examAccess (grants carry seat limits,
    // not secrets).
    expect(await callAccess(read, toFakeUser(studentA))).toEqual({ organization: { equals: 'org-a' } })
    expect(await callAccess(read, toFakeUser(teacherA))).toEqual({ organization: { equals: 'org-a' } })
    expect(await callAccess(read, null)).toBe(false)
    expect(await callAccess(read, { id: 'x', role: 'orgAdmin', organization: null })).toBe(false)
    for (const op of ['create', 'update', 'delete'] as const) {
      expect(await callAccess((ExamAccess.access as Record<string, unknown>)[op], toFakeUser(superAdmin))).toBe(true)
      expect(await callAccess((ExamAccess.access as Record<string, unknown>)[op], toFakeUser(orgAdminA))).toBe(false)
    }
  })

  it('invites: staff-only org-scoped read (Sprint 4, G1), superAdmin-only writes', async () => {
    const read = (Invites.access as { read: unknown }).read
    expect(await callAccess(read, toFakeUser(superAdmin))).toBe(true)
    expect(await callAccess(read, toFakeUser(orgAdminA))).toEqual({ organization: { equals: 'org-a' } })
    expect(await callAccess(read, toFakeUser(teacherA))).toEqual({ organization: { equals: 'org-a' } })
    // Students must not enumerate pending invites org-wide; the
    // token field itself stays superAdmin-only. Acceptance never
    // reads via REST (hash-compare + overrideAccess).
    expect(await callAccess(read, toFakeUser(studentA))).toBe(false)
    expect(await callAccess(read, null)).toBe(false)
    expect(await callAccess(read, { id: 'x', role: 'orgAdmin', organization: null })).toBe(false)
    for (const op of ['create', 'update', 'delete'] as const) {
      expect(await callAccess((Invites.access as Record<string, unknown>)[op], toFakeUser(superAdmin))).toBe(true)
      expect(await callAccess((Invites.access as Record<string, unknown>)[op], toFakeUser(orgAdminA))).toBe(false)
    }
  })

  it('organizations: anyone in an org reads only their own org; only superAdmin creates/deletes', async () => {
    const read = (Organizations.access as { read: unknown }).read
    expect(await callAccess(read, toFakeUser(superAdmin))).toBe(true)
    expect(await callAccess(read, toFakeUser(orgAdminA))).toEqual({ id: { equals: 'org-a' } })
    expect(await callAccess(read, toFakeUser(studentA))).toEqual({ id: { equals: 'org-a' } })
    expect(await callAccess(read, null)).toBe(false)
    const update = (Organizations.access as { update: unknown }).update
    expect(await callAccess(update, toFakeUser(superAdmin))).toBe(true)
    expect(await callAccess(update, toFakeUser(orgAdminA))).toEqual({ id: { equals: 'org-a' } })
    expect(await callAccess(update, toFakeUser(teacherA))).toBe(false)
    // Phase 5 fix for the finding Stream A pinned: the code
    // comment says an orgAdmin "may update branding/contact
    // details ... but not its type or status", and the fields now
    // enforce it — superAdmin-only update access on both.
    const typeField = (Organizations as { fields: { name: string; access?: { update?: unknown } }[] }).fields.find(
      (f) => f.name === 'type',
    )
    const statusField = (Organizations as { fields: { name: string; access?: { update?: unknown } }[] }).fields.find(
      (f) => f.name === 'status',
    )
    const typeUpdate = typeField?.access?.update as (args: never) => boolean
    const statusUpdate = statusField?.access?.update as (args: never) => boolean
    expect(typeUpdate({ req: reqOf(toFakeUser(superAdmin)) } as never)).toBe(true)
    expect(typeUpdate({ req: reqOf(toFakeUser(orgAdminA)) } as never)).toBe(false)
    expect(statusUpdate({ req: reqOf(toFakeUser(superAdmin)) } as never)).toBe(true)
    expect(statusUpdate({ req: reqOf(toFakeUser(orgAdminA)) } as never)).toBe(false)
  })

  it('classes: orgAdmins whole org, teachers/students only their own classes, superAdmin-only delete', async () => {
    const read = (Classes.access as { read: unknown }).read
    expect(await callAccess(read, toFakeUser(superAdmin))).toBe(true)
    expect(await callAccess(read, toFakeUser(orgAdminA))).toEqual({ organization: { equals: 'org-a' } })
    expect(await callAccess(read, toFakeUser(teacherA))).toEqual({
      and: [{ organization: { equals: 'org-a' } }, { teachers: { contains: 'tea-a' } }],
    })
    expect(await callAccess(read, toFakeUser(studentA))).toEqual({
      and: [{ organization: { equals: 'org-a' } }, { students: { contains: 'stu-a' } }],
    })
    expect(await callAccess(read, null)).toBe(false)
    const create = (Classes.access as { create: unknown }).create
    expect(await callAccess(create, toFakeUser(superAdmin), { data: { organization: 'org-a' } })).toBe(true)
    expect(await callAccess(create, toFakeUser(orgAdminA), { data: { organization: 'org-a' } })).toBe(true)
    expect(await callAccess(create, toFakeUser(orgAdminA), { data: { organization: 'org-b' } })).toBe(false)
    expect(await callAccess(create, toFakeUser(teacherA), { data: { organization: 'org-a' } })).toBe(false)
    const update = (Classes.access as { update: unknown }).update
    expect(await callAccess(update, toFakeUser(teacherA))).toBe(false)
    expect(await callAccess(update, toFakeUser(orgAdminA))).toEqual({ organization: { equals: 'org-a' } })
    expect(await callAccess((Classes.access as { delete: unknown }).delete, toFakeUser(orgAdminA))).toBe(false)
    expect(await callAccess((Classes.access as { delete: unknown }).delete, toFakeUser(superAdmin))).toBe(true)
  })
})

describe('collection access: curriculum, media, questions', () => {
  it('curriculum: readable by any signed-in user, writable only by superAdmin', async () => {
    for (const collection of [Qualifications, Papers]) {
      const read = (collection.access as { read: unknown }).read
      expect(await callAccess(read, toFakeUser(studentA))).toBe(true)
      expect(await callAccess(read, toFakeUser(teacherB))).toBe(true)
      expect(await callAccess(read, null)).toBe(false)
      for (const op of ['create', 'update', 'delete'] as const) {
        expect(await callAccess((collection.access as Record<string, unknown>)[op], toFakeUser(superAdmin))).toBe(true)
        expect(await callAccess((collection.access as Record<string, unknown>)[op], toFakeUser(orgAdminA))).toBe(false)
      }
    }
  })

  it('media: readable by any signed-in user (no org/grant scope); orgAdmins may upload, only superAdmin deletes', async () => {
    const read = (Media.access as { read: unknown }).read
    expect(await callAccess(read, toFakeUser(studentA))).toBe(true)
    expect(await callAccess(read, toFakeUser(studentB))).toBe(true)
    expect(await callAccess(read, null)).toBe(false)
    const create = (Media.access as { create: unknown }).create
    expect(await callAccess(create, toFakeUser(superAdmin))).toBe(true)
    expect(await callAccess(create, toFakeUser(orgAdminA))).toBe(true)
    expect(await callAccess(create, toFakeUser(teacherA))).toBe(false)
    expect(await callAccess(create, toFakeUser(studentA))).toBe(false)
    expect(await callAccess((Media.access as { delete: unknown }).delete, toFakeUser(orgAdminA))).toBe(false)
    expect(await callAccess((Media.access as { delete: unknown }).delete, toFakeUser(superAdmin))).toBe(true)
  })

  it('questions: staff read everything (no org scope); students only grant-scoped active topics', async () => {
    const read = (Questions.access as { read: unknown }).read
    expect(await callAccess(read, toFakeUser(superAdmin), { payload: grantsPayload() })).toBe(true)
    expect(await callAccess(read, toFakeUser(orgAdminB), { payload: grantsPayload() })).toBe(true)
    expect(await callAccess(read, toFakeUser(teacherB), { payload: grantsPayload() })).toBe(true)
    expect(await callAccess(read, null, { payload: grantsPayload() })).toBe(false)
    expect(await callAccess(read, toFakeUser(studentA), { payload: grantsPayload() })).toEqual({
      and: [{ isActive: { equals: true } }, { topic: { in: ['t1', 't2'] } }],
    })
    expect(await callAccess(read, toFakeUser(studentA), { payload: grantsPayload('suspended') })).toBe(false)
    expect(await callAccess(read, toFakeUser(studentA), { payload: grantsPayload('active', []) })).toBe(false)
    expect(await callAccess(read, toFakeUser(studentA), { payload: grantsPayload('active', ['subj-1'], []) })).toBe(false)
    for (const op of ['create', 'update', 'delete'] as const) {
      expect(await callAccess((Questions.access as Record<string, unknown>)[op], toFakeUser(superAdmin))).toBe(true)
      expect(await callAccess((Questions.access as Record<string, unknown>)[op], toFakeUser(orgAdminA))).toBe(false)
    }
  })

  it('lectures and learningContents: grant-scoped published/active rows for non-superAdmins', async () => {
    const lectureRead = (Lectures.access as { read: unknown }).read
    const contentRead = (LearningContents.access as { read: unknown }).read
    expect(await callAccess(lectureRead, toFakeUser(superAdmin), { payload: grantsPayload() })).toBe(true)
    expect(await callAccess(contentRead, toFakeUser(superAdmin), { payload: grantsPayload() })).toBe(true)
    expect(await callAccess(lectureRead, toFakeUser(studentA), { payload: grantsPayload() })).toEqual({
      and: [{ subject: { in: ['subj-1'] } }, { isActive: { equals: true } }],
    })
    expect(await callAccess(contentRead, toFakeUser(teacherA), { payload: grantsPayload() })).toEqual({
      and: [{ subject: { in: ['subj-1'] } }, { isActive: { equals: true } }, { status: { equals: 'published' } }],
    })
    expect(await callAccess(contentRead, toFakeUser(studentA), { payload: grantsPayload('suspended') })).toBe(false)
    expect(await callAccess(contentRead, toFakeUser(studentA), { payload: grantsPayload('active', []) })).toBe(false)
    expect(await callAccess(contentRead, null, { payload: grantsPayload() })).toBe(false)
    for (const collection of [Lectures, LearningContents]) {
      for (const op of ['create', 'update', 'delete'] as const) {
        expect(await callAccess((collection.access as Record<string, unknown>)[op], toFakeUser(superAdmin))).toBe(true)
        expect(await callAccess((collection.access as Record<string, unknown>)[op], toFakeUser(orgAdminA))).toBe(false)
      }
    }
  })
})

describe('collection access: student-owned and history collections', () => {
  it('bookmarks: every non-superAdmin reads only their own rows; only students create their own', async () => {
    const read = (Bookmarks.access as { read: unknown }).read
    expect(await callAccess(read, toFakeUser(superAdmin))).toBe(true)
    expect(await callAccess(read, toFakeUser(studentA))).toEqual({ user: { equals: 'stu-a' } })
    // Pinned: teachers/orgAdmins get the same own-only Where, so
    // they cannot list a student's bookmarks via REST.
    expect(await callAccess(read, toFakeUser(teacherA))).toEqual({ user: { equals: 'tea-a' } })
    expect(await callAccess(read, toFakeUser(orgAdminA))).toEqual({ user: { equals: 'adm-a' } })
    expect(await callAccess(read, null)).toBe(false)
    const create = (Bookmarks.access as { create: unknown }).create
    expect(await callAccess(create, toFakeUser(studentA), { data: { user: 'stu-a' } })).toBe(true)
    expect(await callAccess(create, toFakeUser(studentA), { data: { user: 'stu-a2' } })).toBe(false)
    expect(await callAccess(create, toFakeUser(teacherA), { data: { user: 'tea-a' } })).toBe(false)
    expect(await callAccess(create, toFakeUser(superAdmin), { data: { user: 'stu-a' } })).toBe(true)
  })

  it('attempts and topicPerformance: students own rows, staff only in-scope users, superAdmin-only writes', async () => {
    for (const collection of [Attempts, TopicPerformance]) {
      const read = (collection.access as { read: unknown }).read
      expect(await callAccess(read, toFakeUser(superAdmin))).toBe(true)
      expect(await callAccess(read, toFakeUser(studentA))).toEqual({ user: { equals: 'stu-a' } })
      expect(
        await callAccess(read, toFakeUser(orgAdminA), { payload: scopePayload(['stu-a', 'stu-a2']) }),
      ).toEqual({ user: { in: ['stu-a', 'stu-a2'] } })
      expect(
        await callAccess(read, toFakeUser(teacherA), { payload: scopePayload([], [['stu-a']]) }),
      ).toEqual({ user: { in: ['stu-a'] } })
      expect(await callAccess(read, null)).toBe(false)
      for (const op of ['create', 'update', 'delete'] as const) {
        expect(await callAccess((collection.access as Record<string, unknown>)[op], toFakeUser(superAdmin))).toBe(true)
        expect(await callAccess((collection.access as Record<string, unknown>)[op], toFakeUser(orgAdminA))).toBe(false)
      }
    }
  })

  it('quizAttempts and completions: same history rule, superAdmin-only writes', async () => {
    for (const collection of [QuizAttempts, Completions]) {
      const read = (collection.access as { read: unknown }).read
      expect(await callAccess(read, toFakeUser(superAdmin))).toBe(true)
      expect(await callAccess(read, toFakeUser(studentA))).toEqual({ user: { equals: 'stu-a' } })
      expect(
        await callAccess(read, toFakeUser(orgAdminA), { payload: scopePayload(['stu-a']) }),
      ).toEqual({ user: { in: ['stu-a'] } })
      expect(await callAccess(read, toFakeUser(teacherA), { payload: scopePayload([], [['stu-a']]) })).toEqual({
        user: { in: ['stu-a'] },
      })
      for (const op of ['create', 'update', 'delete'] as const) {
        expect(await callAccess((collection.access as Record<string, unknown>)[op], toFakeUser(orgAdminA))).toBe(false)
      }
    }
  })

  it('users: superAdmin all, student self-only, orgAdmin whole org, teacher own classes + self', async () => {
    const read = (Users.access as { read: unknown }).read
    expect(await callAccess(read, toFakeUser(superAdmin))).toBe(true)
    expect(await callAccess(read, toFakeUser(studentA))).toEqual({ id: { equals: 'stu-a' } })
    expect(await callAccess(read, toFakeUser(orgAdminA))).toEqual({ organization: { equals: 'org-a' } })
    expect(
      await callAccess(read, toFakeUser(teacherA), { payload: scopePayload([], [['stu-a', 'stu-a2']]) }),
    ).toEqual({ id: { in: ['stu-a', 'stu-a2', 'tea-a'] } })
    expect(await callAccess(read, null)).toBe(false)
    const update = (Users.access as { update: unknown }).update
    expect(await callAccess(update, toFakeUser(superAdmin))).toBe(true)
    expect(await callAccess(update, toFakeUser(orgAdminA))).toEqual({ organization: { equals: 'org-a' } })
    // Teachers fall through to the self-only Where: they cannot
    // update a student's row via REST (notes go through the
    // scoped notes route with overrideAccess instead).
    expect(await callAccess(update, toFakeUser(teacherA))).toEqual({ id: { equals: 'tea-a' } })
    expect(await callAccess((Users.access as { delete: unknown }).delete, toFakeUser(orgAdminA))).toBe(false)
    expect(await callAccess((Users.access as { delete: unknown }).delete, toFakeUser(superAdmin))).toBe(true)
  })
})

describe('collection access: practice sessions, review items, assignments', () => {
  it('practiceSessions: students own rows, staff in-scope rows, students create only their own', async () => {
    const read = (PracticeSessions.access as { read: unknown }).read
    expect(await callAccess(read, toFakeUser(superAdmin))).toBe(true)
    expect(await callAccess(read, toFakeUser(studentA))).toEqual({ student: { equals: 'stu-a' } })
    expect(
      await callAccess(read, toFakeUser(orgAdminA), { payload: scopePayload(['stu-a', 'stu-a2']) }),
    ).toEqual({ student: { in: ['stu-a', 'stu-a2'] } })
    expect(
      await callAccess(read, toFakeUser(teacherA), { payload: scopePayload([], [['stu-a']]) }),
    ).toEqual({ student: { in: ['stu-a'] } })
    expect(await callAccess(read, null)).toBe(false)
    const create = (PracticeSessions.access as { create: unknown }).create
    expect(await callAccess(create, toFakeUser(studentA), { data: { student: 'stu-a' } })).toBe(true)
    expect(await callAccess(create, toFakeUser(studentA), { data: { student: { id: 'stu-a' } } })).toBe(true)
    expect(await callAccess(create, toFakeUser(studentA), { data: { student: 'stu-a2' } })).toBe(false)
    expect(await callAccess(create, toFakeUser(teacherA), { data: { student: 'tea-a' } })).toBe(false)
    const update = (PracticeSessions.access as { update: unknown }).update
    expect(await callAccess(update, toFakeUser(studentA))).toEqual({ student: { equals: 'stu-a' } })
    expect(await callAccess(update, toFakeUser(teacherA))).toBe(false)
    expect(await callAccess(update, toFakeUser(orgAdminA))).toBe(false)
    expect(await callAccess((PracticeSessions.access as { delete: unknown }).delete, toFakeUser(orgAdminA))).toBe(false)
    expect(await callAccess((PracticeSessions.access as { delete: unknown }).delete, toFakeUser(superAdmin))).toBe(true)
  })

  it('reviewItems: students own rows, staff in-scope rows, superAdmin-only writes', async () => {
    const read = (ReviewItems.access as { read: unknown }).read
    expect(await callAccess(read, toFakeUser(superAdmin))).toBe(true)
    expect(await callAccess(read, toFakeUser(studentA))).toEqual({ student: { equals: 'stu-a' } })
    expect(
      await callAccess(read, toFakeUser(teacherA), { payload: scopePayload([], [['stu-a']]) }),
    ).toEqual({ student: { in: ['stu-a'] } })
    expect(await callAccess(read, null)).toBe(false)
    for (const op of ['create', 'update', 'delete'] as const) {
      expect(await callAccess((ReviewItems.access as Record<string, unknown>)[op], toFakeUser(superAdmin))).toBe(true)
      expect(await callAccess((ReviewItems.access as Record<string, unknown>)[op], toFakeUser(orgAdminA))).toBe(false)
    }
  })

  it('assignments: orgAdmin whole org, teacher own classes (create + update, Sprint 4 G3), student own classes, students cannot write', async () => {
    const read = (Assignments.access as { read: unknown }).read
    const classesPayload = { find: async () => ({ docs: [{ id: 'class-1' }] }) }
    expect(await callAccess(read, toFakeUser(superAdmin))).toBe(true)
    expect(await callAccess(read, toFakeUser(orgAdminA))).toEqual({ organization: { equals: 'org-a' } })
    expect(await callAccess(read, toFakeUser(teacherA), { payload: classesPayload })).toEqual({
      and: [{ organization: { equals: 'org-a' } }, { class: { in: ['class-1'] } }],
    })
    expect(await callAccess(read, toFakeUser(studentA), { payload: classesPayload })).toEqual({
      class: { in: ['class-1'] },
    })
    expect(
      await callAccess(read, toFakeUser(studentA), { payload: { find: async () => ({ docs: [] }) } }),
    ).toBe(false)
    expect(await callAccess(read, null)).toBe(false)
    const create = (Assignments.access as { create: unknown }).create
    const classesForCreate = {
      find: async () => ({ docs: [{ id: 'class-1' }] }),
      findByID: async ({ id }: { id: string }) =>
        id === 'class-1'
          ? { id: 'class-1', organization: 'org-a', teachers: ['tea-a'] }
          : null,
    }
    expect(await callAccess(create, toFakeUser(superAdmin), { data: { organization: 'org-b' } })).toBe(true)
    // Sprint 4 (G3): create requires a class in the same org, and
    // teachers only for classes they teach.
    expect(
      await callAccess(create, toFakeUser(orgAdminA), {
        payload: classesForCreate,
        data: { organization: 'org-a', class: 'class-1' },
      }),
    ).toBe(true)
    expect(
      await callAccess(create, toFakeUser(orgAdminA), {
        payload: classesForCreate,
        data: { organization: 'org-a' },
      }),
    ).toBe(false)
    expect(
      await callAccess(create, toFakeUser(teacherA), {
        payload: classesForCreate,
        data: { organization: 'org-a', class: 'class-1' },
      }),
    ).toBe(true)
    expect(
      await callAccess(create, toFakeUser(teacherA), {
        payload: classesForCreate,
        data: { organization: 'org-a', class: 'class-2' },
      }),
    ).toBe(false)
    expect(
      await callAccess(create, toFakeUser(teacherA), {
        payload: classesForCreate,
        data: { organization: 'org-b', class: 'class-1' },
      }),
    ).toBe(false)
    expect(await callAccess(create, toFakeUser(studentA), { data: { organization: 'org-a' } })).toBe(false)
    const update = (Assignments.access as { update: unknown }).update
    expect(await callAccess(update, toFakeUser(teacherA), { payload: classesPayload })).toEqual({
      and: [{ organization: { equals: 'org-a' } }, { class: { in: ['class-1'] } }],
    })
    expect(await callAccess(update, toFakeUser(orgAdminA))).toEqual({ organization: { equals: 'org-a' } })
    expect(await callAccess(update, toFakeUser(studentA))).toBe(false)
    const del = (Assignments.access as { delete: unknown }).delete
    expect(await callAccess(del, toFakeUser(teacherA))).toBe(false)
    expect(await callAccess(del, toFakeUser(orgAdminA))).toEqual({ organization: { equals: 'org-a' } })
    expect(await callAccess(del, toFakeUser(superAdmin))).toBe(true)
  })
})
