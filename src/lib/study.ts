import type { Payload } from 'payload'
import { canStudentReadContent, idOf, type Actor } from './access-rules'
import { getLiveGrants } from './grants'
import { groupPastPapers, projectPastPaperForReader, type PastPaperBrowseRow } from './past-papers'
import { projectContentForStudent, validateLearningContent, type LearningContentDocument } from './learning-content'
import type { SessionUser } from './auth'

export interface StudyResourceView {
  id: string
  slug: string
  kind: string
  status: string
  title: string
  subject: { id: string; name: string } | null
  lecture: { id: string; title: string } | null
  topic: { id: string; name: string } | null
  year: number | null
  revision: number
  publishedAt: string | null
  /** Student projection (answer keys stripped) or the full snapshot for staff. */
  content: unknown
  sourceFile: { url: string | null; alt: string } | null
}

function plainRef(v: unknown): { id: string; name: string } | null {
  if (!v || typeof v !== 'object') return null
  const o = v as { id?: unknown; name?: string }
  return o.id === undefined ? null : { id: String(o.id), name: o.name ?? '' }
}

function plainLecture(v: unknown): { id: string; title: string } | null {
  if (!v || typeof v !== 'object') return null
  const o = v as { id?: unknown; title?: string }
  return o.id === undefined ? null : { id: String(o.id), title: o.title ?? '' }
}

/** Load published study resources visible to this user, grant-scoped. */
export async function loadStudyResources(
  payload: Payload,
  user: SessionUser,
  filters: { id?: string; kind?: string; subject?: string; limit?: number } = {},
): Promise<{ resources: StudyResourceView[]; subjects: { id: string; name: string; qualificationName: string | null; boardName: string | null }[]; lectures: { id: string; title: string; subjectId: string; sequence: number }[] }> {
  if (!user.organizationId) return { resources: [], subjects: [], lectures: [] }
  const grants = await getLiveGrants(payload, user.organizationId)
  const subjectIds = [...new Set(grants.map((g) => g.subjectId).filter(Boolean))]
  if (subjectIds.length === 0) return { resources: [], subjects: [], lectures: [] }

  const where: Record<string, unknown> = {
    status: { equals: 'published' },
    isActive: { equals: true },
    subject: { in: subjectIds },
  }
  if (filters.id) where.id = { equals: filters.id }
  if (filters.kind) where.kind = { equals: filters.kind }
  if (filters.subject) where.subject = { equals: filters.subject }

  const res = await payload.find({
    collection: 'learningContents',
    where: where as never,
    limit: filters.limit ?? 100,
    depth: 2,
    overrideAccess: true,
  })

  const resources: StudyResourceView[] = res.docs.map((doc: any) => {
    const snapshot = (doc.publishedSnapshot ?? doc.document) as LearningContentDocument
    const { content } = validateLearningContent(snapshot)
    const projected =
      user.role === 'student' && content ? projectContentForStudent(content) : (content ?? snapshot)
    const media = doc.sourceFile
    return {
      id: String(doc.id),
      slug: doc.slug,
      kind: doc.kind,
      status: doc.status,
      title: doc.title,
      subject: plainRef(doc.subject),
      lecture: plainLecture(doc.lecture),
      topic: plainRef(doc.topic),
      year: typeof doc.year === 'number' ? doc.year : null,
      revision: doc.revision ?? 0,
      publishedAt: doc.publishedAt ?? null,
      content: projected,
      sourceFile: media
        ? { url: media?.cloudinarySecureUrl ?? media?.url ?? null, alt: media?.alt ?? '' }
        : null,
    }
  })

  const subjectDocs: any[] = (
    await payload.find({ collection: 'subjects', where: { id: { in: subjectIds } }, limit: 100, depth: 1, overrideAccess: true })
  ).docs
  const lectureDocs: any[] = (
    await payload.find({
      collection: 'lectures',
      where: { subject: { in: subjectIds }, isActive: { equals: true } },
      limit: 200,
      depth: 0,
      overrideAccess: true,
      sort: 'sequence',
    })
  ).docs

  return {
    resources,
    subjects: subjectDocs.map((s) => ({
      id: String(s.id),
      name: s.name,
      qualificationName: typeof s.qualification === 'object' ? (s.qualification?.name ?? null) : null,
      boardName: typeof s.board === 'object' ? (s.board?.name ?? null) : null,
    })),
    lectures: lectureDocs.map((l) => ({
      id: String(l.id),
      title: l.title,
      subjectId: idOf(l.subject) ?? '',
      sequence: l.sequence ?? 1,
    })),
  }
}

/**
 * Past-paper PDFs visible to this user for one subject, grouped by
 * year/session. Grant-scoped exactly like study resources: only
 * published, active rows for subjects covered by a live grant of
 * the user's organization. The returned rows carry metadata +
 * sourceUrl only — extractedText is stripped for every reader
 * here (the collection field access keeps it superAdmin-only
 * through the API too). Distinct from authored `paper` learning
 * content: these are source PDFs that open in a new tab.
 */
export async function loadPastPapers(
  payload: Payload,
  user: SessionUser,
  subjectId: string,
): Promise<ReturnType<typeof groupPastPapers>> {
  if (!user.organizationId) return []
  const grants = await getLiveGrants(payload, user.organizationId)
  if (!grants.some((g) => g.subjectId === subjectId)) return []
  const res = await payload.find({
    collection: 'pastPapers',
    where: {
      and: [
        { subject: { equals: subjectId } },
        { status: { equals: 'published' } },
        { isActive: { equals: true } },
      ],
    },
    limit: 500,
    depth: 1,
    overrideAccess: true,
  })
  const docs = res.docs.map((doc: any) => projectPastPaperForReader(doc, user.role))
  const byId = new Map<string, any>(docs.map((d: any) => [String(d.id), d]))
  const rows: PastPaperBrowseRow[] = docs.map((doc: any) => {
    const paired = doc.pairedPaper ? byId.get(idOf(doc.pairedPaper) ?? '') : null
    return {
      id: String(doc.id),
      title: doc.title,
      year: doc.year,
      session: doc.session,
      type: doc.type,
      paperNumber: doc.paperNumber,
      variant: typeof doc.variant === 'number' ? doc.variant : null,
      filename: doc.filename,
      sourceUrl: doc.sourceUrl,
      pages: typeof doc.pages === 'number' ? doc.pages : null,
      pairedPaperId: paired ? String(paired.id) : null,
      pairedSourceUrl: paired ? paired.sourceUrl : null,
    }
  })
  return groupPastPapers(rows)
}

/**
 * Server-side gate for a student acting on one published item
 * (complete / grade). Returns the raw doc or an error status.
 */
export async function assertStudentMayUseContent(
  payload: Payload,
  user: SessionUser,
  contentId: string,
): Promise<{ doc: any } | { status: number; error: string }> {
  const doc: any = await payload
    .findByID({ collection: 'learningContents', id: contentId, depth: 1, overrideAccess: true })
    .catch(() => null)
  if (!doc) return { status: 404, error: 'Content not found.' }
  const org: any = await payload
    .findByID({ collection: 'organizations', id: user.organizationId!, depth: 0, overrideAccess: true })
    .catch(() => null)
  if (!org || org.status !== 'active') return { status: 403, error: 'Organization access is suspended.' }
  const grants = await getLiveGrants(payload, user.organizationId!)
  const actor: Actor = { id: user.id, role: 'student', organizationId: user.organizationId, status: user.status }
  const allowed = canStudentReadContent(
    actor,
    {
      id: String(doc.id),
      subjectId: idOf(doc.subject) ?? '',
      status: doc.status,
      isActive: Boolean(doc.isActive),
    },
    grants,
    { id: String(org.id), type: org.type, status: org.status },
  )
  if (!allowed) return { status: 403, error: 'Your organization does not have access to this content.' }
  return { doc }
}
