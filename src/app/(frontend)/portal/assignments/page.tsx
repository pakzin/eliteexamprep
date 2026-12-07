import { getSessionUser } from '@/lib/auth'
import { formatDate } from '@/lib/format-date'
import { getPayloadClient } from '@/lib/payload'
import { idOf } from '@/lib/access-rules'
import { AssignmentForm } from '@/components/AssignmentForm'

export const dynamic = 'force-dynamic'

const STATUS_STYLES: Record<string, string> = {
  'not started': 'bg-slate-100 text-slate-600 ring-slate-300',
  'in progress': 'bg-amber-50 text-amber-700 ring-amber-200',
  completed: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  late: 'bg-red-50 text-red-700 ring-red-200',
}

/** /portal/assignments — create assignments and see per-student status and score. */
export default async function AssignmentsPage() {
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

  return (
    <div>
      <h1 className="text-2xl font-bold">Assignments</h1>
      <p className="mt-1 text-sm text-slate-600">Set topic practice, quizzes or study items for a class, with a due date.</p>

      <AssignmentForm
        classes={classes.map((c) => ({ id: String(c.id), name: c.name }))}
        topics={topics.map((t) => ({
          id: String(t.id),
          name: t.name,
          subjectName: typeof t.subject === 'object' ? (t.subject?.name ?? '') : '',
        }))}
        studyItems={studyItems.map((s) => ({ id: String(s.id), title: s.title, kind: s.kind }))}
      />

      <section className="mt-8">
        <h2 className="text-lg font-semibold">Current assignments</h2>
        {assignments.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">No assignments yet.</p>
        ) : (
          <ul className="mt-3 space-y-4">
            {assignments.map((a: any) => {
              const klass = classById.get(idOf(a.class) ?? '')
              const classStudents = (klass?.students ?? []).map((s: unknown) => idOf(s)).filter(Boolean) as string[]
              return (
                <li key={String(a.id)} className="rounded-lg bg-white p-4 ring-1 ring-slate-200">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="font-medium">{a.title}</p>
                    <p className="text-sm text-slate-500">
                      {klass?.name ?? ''} · {a.type} · due {formatDate(a.dueAt)} · {a.status}
                    </p>
                  </div>
                  {classStudents.length === 0 ? (
                    <p className="mt-2 text-sm text-slate-500">No students in this class yet.</p>
                  ) : (
                    <div className="mt-3 overflow-x-auto">
                      <table className="w-full min-w-[480px] text-left text-sm">
                        <thead>
                          <tr className="border-b">
                            <th className="py-1 pr-3">Student</th>
                            <th className="py-1 pr-3">Status</th>
                            <th className="py-1">Score</th>
                          </tr>
                        </thead>
                        <tbody>
                          {classStudents.map((sid) => {
                            const stu = studentById.get(sid)
                            const entry = stu?.assignments.find((x) => x.id === String(a.id))
                            const status = entry?.status ?? 'not started'
                            return (
                              <tr key={sid} className="border-b">
                                <td className="py-1 pr-3">{stu?.name ?? sid}</td>
                                <td className="py-1 pr-3">
                                  <span className={`rounded-full px-2 py-0.5 text-xs ring-1 ${STATUS_STYLES[status] ?? ''}`}>{status}</span>
                                </td>
                                <td className="py-1">{entry?.scorePercent === null || entry?.scorePercent === undefined ? '—' : `${entry.scorePercent}%`}</td>
                              </tr>
                            )
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </div>
  )
}
