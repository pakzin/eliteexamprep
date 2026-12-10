/**
 * Pure access rules. Payload collection `access` functions (see
 * src/collections/*) delegate to these so the same rules are unit-tested
 * here and enforced on the server — never only in the UI.
 *
 * Conventions: every id is a string (Payload may return numbers for
 * Postgres ids in some contexts, so callers normalise with `idOf`).
 * Dates are compared as instants; a grant is live on its startDate and
 * endDate (inclusive, whole days in the org's local sense are handled by
 * the caller storing endDate as end-of-day where needed).
 */

export type Role = 'superAdmin' | 'orgAdmin' | 'teacher' | 'student'
export type OrgType = 'institute' | 'independentTeacher'
export type OrgStatus = 'active' | 'suspended'

export const idOf = (v: unknown): string | null => {
  if (v === null || v === undefined) return null
  if (typeof v === 'object') {
    const obj = v as { id?: unknown }
    return obj.id === undefined ? null : String(obj.id)
  }
  return String(v)
}

export interface Actor {
  id: string
  role: Role
  organizationId: string | null
  status?: 'invited' | 'active' | 'suspended'
  /** Class ids the teacher is assigned to (teachers only). */
  classIds?: string[]
}

export interface OrganizationLike {
  id: string
  type: OrgType
  status: OrgStatus
}

export interface ExamAccessLike {
  organizationId: string
  subjectId: string
  qualificationId?: string | null
  boardId?: string | null
  seatLimit: number
  startDate: string | Date
  endDate: string | Date
  isActive: boolean
}

export interface QuestionLike {
  id: string
  subjectId: string
  isActive: boolean
}

export interface StudyContentLike {
  id: string
  subjectId: string
  status: 'draft' | 'in review' | 'published'
  isActive: boolean
}

export interface PastPaperLike {
  id: string
  subjectId: string
  status: 'draft' | 'published'
  isActive: boolean
}

/**
 * Past-paper PDF rule (see src/lib/past-papers.ts for why this is
 * distinct from authored `paper` learning content). Students read
 * only *published*, active rows whose subject is covered by a live
 * grant of their own organization — the same grant rule as study
 * content. OrgAdmins/teachers read active rows for grant-covered
 * subjects of their own organization, including drafts (so staff
 * can review before publishing), with no class scoping: content
 * access in this app is grant-scoped, not class-scoped.
 * SuperAdmins read everything. The extracted text itself is a
 * separate field-level rule (superAdmin only) — see
 * projectPastPaperForReader and the collection field access.
 */
export function canReadPastPaper(
  actor: Actor,
  paper: PastPaperLike,
  grants: ExamAccessLike[],
  organization: OrganizationLike | null,
  now: Date = new Date(),
): boolean {
  if (actor.role === 'superAdmin') return true
  if (actor.role !== 'student' && actor.role !== 'orgAdmin' && actor.role !== 'teacher') return false
  if (!actor.organizationId) return false
  if (organization && organization.status !== 'active') return false
  if (!paper.isActive) return false
  if (actor.role === 'student' && paper.status !== 'published') return false
  return grants.some((grant) => {
    if (grant.organizationId !== actor.organizationId) return false
    if (!grant.isActive) return false
    if (grant.subjectId !== paper.subjectId) return false
    const start = new Date(grant.startDate).getTime()
    const end = new Date(grant.endDate).getTime()
    const t = now.getTime()
    return t >= start && t <= end
  })
}

/** Student-only past-paper rule, mirroring canStudentReadContent. */
export function canStudentReadPastPaper(
  actor: Actor,
  paper: PastPaperLike,
  grants: ExamAccessLike[],
  organization: OrganizationLike | null,
  now: Date = new Date(),
): boolean {
  if (actor.role !== 'student') return false
  return canReadPastPaper(actor, paper, grants, organization, now)
}

/**
 * Student study-content rule: like questions, but gated on publication.
 * A student reads only *published*, active content whose subject is
 * covered by a live grant of their own organization. Drafts are never
 * visible outside the admin panel, and a suspended organization or an
 * expired grant removes access while history (attempts/completions)
 * is kept separately.
 */
export function canStudentReadContent(
  actor: Actor,
  content: StudyContentLike,
  grants: ExamAccessLike[],
  organization: OrganizationLike | null,
  now: Date = new Date(),
): boolean {
  if (actor.role !== 'student') return false
  if (!actor.organizationId) return false
  if (organization && organization.status !== 'active') return false
  if (!content.isActive || content.status !== 'published') return false
  return grants.some((grant) => {
    if (grant.organizationId !== actor.organizationId) return false
    if (!grant.isActive) return false
    if (grant.subjectId !== content.subjectId) return false
    const start = new Date(grant.startDate).getTime()
    const end = new Date(grant.endDate).getTime()
    const t = now.getTime()
    return t >= start && t <= end
  })
}

export const isSuperAdmin = (actor: Actor | null | undefined): boolean =>
  actor?.role === 'superAdmin'

/**
 * Student content rule: a student reads only *active* questions whose
 * subject is covered by a live grant of their own organization. A
 * suspended organization, an inactive grant, or a grant outside its
 * dates removes access — history (attempts) is kept separately and is
 * unaffected by this function.
 */
export function canStudentReadQuestion(
  actor: Actor,
  question: QuestionLike,
  grants: ExamAccessLike[],
  organization: OrganizationLike | null,
  now: Date = new Date(),
): boolean {
  if (actor.role !== 'student') return false
  if (!actor.organizationId) return false
  if (organization && organization.status !== 'active') return false
  if (!question.isActive) return false
  return grants.some((grant) => {
    if (grant.organizationId !== actor.organizationId) return false
    if (!grant.isActive) return false
    if (grant.subjectId !== question.subjectId) return false
    const start = new Date(grant.startDate).getTime()
    const end = new Date(grant.endDate).getTime()
    const t = now.getTime()
    return t >= start && t <= end
  })
}

export function liveGrantsForSubject(
  grants: ExamAccessLike[],
  organizationId: string,
  subjectId: string,
  now: Date = new Date(),
): ExamAccessLike[] {
  return grants.filter(
    (g) =>
      g.organizationId === organizationId &&
      g.subjectId === subjectId &&
      g.isActive &&
      new Date(g.startDate).getTime() <= now.getTime() &&
      new Date(g.endDate).getTime() >= now.getTime(),
  )
}

/**
 * Grant status for an organization at a moment in time, used to
 * block students whose access has expired or not yet started with
 * a friendly message instead of an empty library.
 */
export type GrantStatus = 'live' | 'expired' | 'not-started' | 'inactive' | 'none'

export function grantStatusForOrg(
  grants: ExamAccessLike[],
  organizationId: string,
  now: Date = new Date(),
): GrantStatus {
  const mine = grants.filter((g) => g.organizationId === organizationId)
  if (mine.length === 0) return 'none'
  const t = now.getTime()
  if (mine.some((g) => g.isActive && new Date(g.startDate).getTime() <= t && new Date(g.endDate).getTime() >= t)) {
    return 'live'
  }
  if (mine.some((g) => g.isActive && new Date(g.endDate).getTime() < t)) return 'expired'
  if (mine.some((g) => g.isActive && new Date(g.startDate).getTime() > t)) return 'not-started'
  return 'inactive'
}

/** Timed-mode limit: question marks × 1.2 minutes (configurable). */
export const TIMED_MINUTES_PER_MARK = 1.2

export function timedLimitSeconds(totalMarks: number, minutesPerMark: number = TIMED_MINUTES_PER_MARK): number {
  return Math.max(60, Math.round(totalMarks * minutesPerMark * 60))
}

/** Server-side timer enforcement: 30 seconds of grace past the limit. */
export const TIMED_GRACE_SECONDS = 30

export function isSessionExpired(
  startedAt: Date | string,
  timeLimitSeconds: number | null | undefined,
  now: Date = new Date(),
): boolean {
  if (!timeLimitSeconds) return false
  const deadline = new Date(startedAt).getTime() + (timeLimitSeconds + TIMED_GRACE_SECONDS) * 1000
  return now.getTime() > deadline
}

/** Seat limit: block new student invites/activations at the limit. */
export function seatsRemaining(seatLimit: number, seatsUsed: number): number {
  return Math.max(0, seatLimit - seatsUsed)
}
export function hasSeatAvailable(seatLimit: number, seatsUsed: number): boolean {
  return seatsUsed < seatLimit
}
export function enforceSeatLimit(
  seatLimit: number,
  seatsUsed: number,
  newStudents = 1,
): { allowed: boolean; reason?: string } {
  if (seatsUsed + newStudents > seatLimit) {
    return {
      allowed: false,
      reason: `Seat limit reached: ${seatsUsed} of ${seatLimit} seats used for this exam access grant.`,
    }
  }
  return { allowed: true }
}

/**
 * Independent-teacher rule: an independentTeacher organization has
 * exactly one staff user (its orgAdmin) and no teacher invites.
 * Only an institute orgAdmin may invite teachers.
 */
export function canInviteTeacher(
  actor: Actor,
  organization: OrganizationLike,
): { allowed: boolean; reason?: string } {
  if (organization.type === 'independentTeacher') {
    return {
      allowed: false,
      reason: 'An independent teacher organization has exactly one staff user and cannot invite teachers.',
    }
  }
  if (actor.role !== 'orgAdmin') {
    return { allowed: false, reason: 'Only an organization admin can invite teachers.' }
  }
  if (actor.organizationId !== organization.id) {
    return { allowed: false, reason: 'You can only invite teachers to your own organization.' }
  }
  return { allowed: true }
}

export function canInviteStudent(
  actor: Actor,
  organization: OrganizationLike,
): { allowed: boolean; reason?: string } {
  if (actor.role !== 'orgAdmin' && actor.role !== 'teacher') {
    return { allowed: false, reason: 'Only organization staff can invite students.' }
  }
  if (actor.organizationId !== organization.id) {
    return { allowed: false, reason: 'You can only invite students to your own organization.' }
  }
  if (organization.status !== 'active') {
    return { allowed: false, reason: 'This organization is suspended.' }
  }
  return { allowed: true }
}

/** Teachers see only students in their own classes; orgAdmins see the whole org. */
export function canSeeStudent(
  actor: Actor,
  student: { id: string; organizationId: string | null },
  studentClassIds: string[],
): boolean {
  if (isSuperAdmin(actor)) return true
  if (!actor.organizationId || student.organizationId !== actor.organizationId) return false
  if (actor.role === 'orgAdmin') return true
  if (actor.role === 'teacher') {
    const mine = new Set(actor.classIds ?? [])
    return studentClassIds.some((c) => mine.has(c))
  }
  return actor.id === student.id
}

/**
 * Own-data collections (practice sessions, review items, AI
 * requests): a student sees only their own rows; staff see rows
 * for students in scope (ids supplied by the caller, resolved
 * from classes/organization); superAdmins see everything.
 */
export function canAccessOwnPracticeRow(
  actor: Actor,
  rowStudentId: string | null,
  staffStudentIds: string[] = [],
): boolean {
  if (isSuperAdmin(actor)) return true
  if (actor.role === 'student') return !!rowStudentId && actor.id === rowStudentId
  if (actor.role === 'orgAdmin' || actor.role === 'teacher') {
    return !!rowStudentId && staffStudentIds.includes(rowStudentId)
  }
  return false
}

/** Audit log: superAdmin everything, orgAdmin only their own org. */
export function canAccessAuditLog(actor: Actor, rowOrganizationId: string | null): boolean {
  if (isSuperAdmin(actor)) return true
  if (actor.role === 'orgAdmin') {
    return !!actor.organizationId && !!rowOrganizationId && actor.organizationId === rowOrganizationId
  }
  return false
}

/**
 * Assignment row rule, with the scope checks the old
 * `canStudentReadAssignment` lacked (Sprint 4): the assignment must
 * belong to the actor's organization, and staff/students are
 * further confined to classes they teach / belong to. Callers
 * resolve the class lists from classes/organization; this helper
 * never trusts a caller-supplied list from another org (the org
 * check runs first). Used by the session-build route when linking
 * a new session to an assignment; the assignments collection read
 * rule enforces the same scoping via Where clauses.
 */
export function canReadAssignment(
  actor: Actor | null | undefined,
  assignment: { organizationId: string | null | undefined; classId: string },
  scope: { studentClassIds?: string[]; teacherClassIds?: string[] } = {},
): boolean {
  if (!actor) return false
  if (isSuperAdmin(actor)) return true
  if (!actor.organizationId || actor.organizationId !== assignment.organizationId) return false
  if (actor.role === 'orgAdmin') return true
  if (actor.role === 'teacher') return (scope.teacherClassIds ?? []).includes(assignment.classId)
  if (actor.role === 'student') return (scope.studentClassIds ?? []).includes(assignment.classId)
  return false
}

/**
/**
 * Question provenance: the `pastPaper` link (which source PDF a
 * question was extracted from) is staff-only, like the answer
 * keys. Students receive the importance MARKER (isImportant /
 * importanceScore / yearsSeen / timesSeen — signals about how
 * often a stem appears, never answers or source text) but never
 * the link itself; the session and library projections are
 * whitelists, so the link cannot leak through them either. The
 * same rule is enforced at field level on the collection
 * (src/collections/Questions.ts); this helper is the unit-tested
 * statement of it.
 */
export function canReadQuestionPastPaperLink(actor: Actor | null | undefined): boolean {
  if (!actor) return false
  return actor.role === 'superAdmin' || actor.role === 'orgAdmin' || actor.role === 'teacher'
}

/**
 * Strip fields a student must never receive before submission.
 * `revealed` is true only for the single question just submitted, in the
 * marking response — the server, never the browser, decides that.
 * Per-part answer keys live inside `parts`, so each part is stripped
 * of its own keys here too (Sprint 4 parts-rule guard): no caller may
 * rely on remembering to strip part keys itself. Part display
 * fields (label/text/marks/hints) are kept, because session
 * projections build on this helper.
 */
export function publicQuestionView<T extends Record<string, unknown>>(
  question: T,
  opts: { role: Role; revealed?: boolean },
): T {
  if (opts.role !== 'student' || opts.revealed) return question
  const copy: Record<string, unknown> = { ...question }
  delete copy.correctAnswer
  delete copy.workedSolution
  if (Array.isArray(copy['parts'])) {
    copy['parts'] = (copy['parts'] as unknown[]).map((part: unknown) => {
      if (!part || typeof part !== 'object') return part
      const strippedPart = { ...(part as Record<string, unknown>) }
      delete strippedPart.correctAnswer
      delete strippedPart.workedSolution
      return strippedPart
    })
  }
  return copy as T
}
