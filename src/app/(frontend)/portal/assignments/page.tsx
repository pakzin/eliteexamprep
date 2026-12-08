import { PageHeader } from '@/components/app/PageHeader'
import { AssignmentCreateDialog } from '@/components/portal/assignment-create-dialog'
import { AssignmentList, type AssignmentListItem } from '@/components/portal/assignment-list'
import { getSessionUser } from '@/lib/auth'
import { getPayloadClient } from '@/lib/payload'
import { idOf } from '@/lib/access-rules'

export const dynamic = 'force-dynamic'

/**
 * /portal/assignments — create assignments and see per-student status and score.
 *
 * Two-click creation: "New assignment" (click 1) opens the create Dialog;
 * "Create assignment" (click 2) submits it. The same Dialog opens
 * pre-filled from the heatmap column header / class page contract:
 * `?new=1&classId=<id>&topicId=<id>` — ids that are not among the
 * staff member's own classes / topics are ignored, so a stale or
 * foreign id can never select a class or topic the user may not use.
 * Per-student status/score rows come from `loadPortalReport`, which
 * derives them with `assignmentStatusForStudent` (sessions / quiz
 * attempts / completions); the page only looks each student up by
 * assignment id and falls back to "not started" with no score.
 * Loading and error states are the portal `loading.tsx` skeletons
 * and `error.tsx` boundary.
 */
export default async function AssignmentsPage({
  searchParams,
}: {
  searchParams: Promise<{ new?: string; classId?: string; topicId?: string }>
}) {
  const params = await searchParams
  const user = await getSessionUser()
  if (!user || !user.organizationId) return null
  const payload = await getPayloadClient()

  // Server-side data loading directly (the API route needs the
  // request cookies, so this page loads the same data itself).
  const classWhere: Record<string, unknown> = { organization: { equals: user.organizationId } }
  if (user.role === 'teacher') classWhere.teachers = { contains: user.id }
  const classes: any[] = (
    await payload.find({ collection: 'classes', where: classWhere as never, limit: 100, depth: 1, overrideAccess: true })
  ).docs
  const topics: any[] = (
    await payload.find({ collection: 'topics', limit: 500, depth: 1, overrideAccess: true })
  ).docs
  const studyItems: any[] = (
    await payload.find({
      collection: 'learningContents',
      where: { status: { equals: 'published' } },
      limit: 100,
      depth: 0,
      overrideAccess: true,
    })
  ).docs

  // Reuse the assignments API logic by loading through the same
  // portal-report helpers: assignments + per-student status.
  const { loadPortalReport } = await import('@/lib/portal-report')
  const report = await loadPortalReport(payload, {
    organizationId: user.organizationId,
    teacherId: user.role === 'teacher' ? user.id : null,
  })
  const assignments: any[] = (
    await payload.find({
      collection: 'assignments',
      where: { organization: { equals: user.organizationId } },
      sort: 'dueAt',
      limit: 100,
      depth: 1,
      overrideAccess: true,
    })
  ).docs
  const classById = new Map(classes.map((c) => [String(c.id), c]))
  const studentById = new Map(report.students.map((s) => [s.id, s]))

  const classOptions = classes.map((c) => ({ id: String(c.id), name: c.name }))
  const topicOptions = topics.map((t) => ({
    id: String(t.id),
    name: t.name,
    subjectName: typeof t.subject === 'object' ? (t.subject?.name ?? '') : '',
  }))
  const initialClassId = classOptions.some((c) => c.id === params.classId) ? params.classId : undefined
  const initialTopicId = topicOptions.some((t) => t.id === params.topicId) ? params.topicId : undefined

  const items: AssignmentListItem[] = assignments.map((a: any) => {
    const klass = classById.get(idOf(a.class) ?? '')
    const classStudents = (klass?.students ?? []).map((s: unknown) => idOf(s)).filter(Boolean) as string[]
    return {
      id: String(a.id),
      title: a.title,
      type: a.type,
      dueAt: a.dueAt,
      status: a.status,
      className: klass?.name ?? '',
      students: classStudents.map((sid) => {
        const stu = studentById.get(sid)
        const entry = stu?.assignments.find((x) => x.id === String(a.id))
        return {
          id: sid,
          name: stu?.name ?? sid,
          status: entry?.status ?? 'not started',
          scorePercent: entry?.scorePercent ?? null,
        }
      }),
    }
  })

  return (
    <div>
      <PageHeader
        title="Assignments"
        description="Set topic practice, quizzes or study items for a class, with a due date."
        breadcrumbs={[{ label: 'Portal', href: '/portal' }, { label: 'Assignments' }]}
        action={
          <AssignmentCreateDialog
            classes={classOptions}
            topics={topicOptions}
            studyItems={studyItems.map((s) => ({ id: String(s.id), title: s.title, kind: s.kind }))}
            defaultOpen={params.new === '1'}
            initialClassId={initialClassId}
            initialTopicId={initialTopicId}
          />
        }
      />

      <section aria-label="Current assignments">
        <AssignmentList assignments={items} />
      </section>
    </div>
  )
}
