import Link from 'next/link'
import { notFound } from 'next/navigation'
import { AlertTriangle, ClipboardList, Users } from 'lucide-react'

import { getSessionUser } from '@/lib/auth'
import { formatDate } from '@/lib/format-date'
import { getPayloadClient } from '@/lib/payload'
import { idOf } from '@/lib/access-rules'
import { loadPortalReport } from '@/lib/portal-report'
import { PageHeader } from '@/components/app/PageHeader'
import { StatCard } from '@/components/app/StatCard'
import { EmptyState } from '@/components/app/States'
import { Badge } from '@/components/ui/badge'
import { buttonVariants } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { cn } from '@/lib/utils'
import {
  HeatmapGrid,
  type HeatmapAttempt,
} from '@/components/portal/heatmap-grid'

export const dynamic = 'force-dynamic'

const ASSIGNMENT_STATUS_VARIANT: Record<string, 'secondary' | 'warning' | 'success' | 'destructive'> = {
  'not started': 'secondary',
  'in progress': 'warning',
  completed: 'success',
  late: 'destructive',
}

/**
 * Class page: Heatmap / Students / Assignments tabs for one class.
 * Scope is enforced server-side: the class must belong to the
 * actor's organisation, and a teacher must be assigned to it.
 * Cross-org (or unassigned-teacher) class ids 404 and leak nothing.
 * The portal report is loaded once; the heatmap, roster and
 * assignment tabs all read from that single load plus one
 * assignments query and one attempts query for cell detail.
 */
export default async function ClassPage({ params }: { params: Promise<{ id: string }> }) {
  const { id: classId } = await params
  const user = await getSessionUser()
  if (!user || !user.organizationId || (user.role !== 'orgAdmin' && user.role !== 'teacher')) return null
  const payload = await getPayloadClient()

  const klass: any = await payload
    .findByID({ collection: 'classes', id: classId, depth: 1, overrideAccess: true })
    .catch(() => null)
  if (!klass || idOf(klass.organization) !== user.organizationId) notFound()
  if (user.role === 'teacher') {
    const teacherIds = (klass.teachers ?? []).map((t: unknown) => idOf(t))
    if (!teacherIds.includes(user.id)) notFound()
  }
  const teacherNames = (klass.teachers ?? [])
    .map((t: unknown) => (typeof t === 'object' ? (t as { name?: string })?.name : null))
    .filter(Boolean) as string[]

  const report = await loadPortalReport(payload, {
    organizationId: user.organizationId,
    teacherId: user.role === 'teacher' ? user.id : null,
    classId,
  })

  const assignments: any[] = (
    await payload.find({
      collection: 'assignments',
      where: { class: { equals: classId } },
      sort: 'dueAt',
      limit: 100,
      depth: 1,
      overrideAccess: true,
    })
  ).docs

  // Cell detail, loaded once: attempts for the class's students,
  // grouped by student + topic, most recent first, capped per cell.
  const detailAttempts: Record<string, HeatmapAttempt[]> = {}
  if (report.students.length > 0) {
    const studentIds = report.students.map((s) => s.id)
    const attempts: any[] = (
      await payload.find({
        collection: 'attempts',
        where: { user: { in: studentIds } },
        sort: '-attemptedAt',
        limit: 1000,
        depth: 1,
        overrideAccess: true,
      })
    ).docs
    for (const attempt of attempts) {
      const studentId = idOf(attempt.user)
      const topicId = idOf(attempt.question?.topic)
      if (!studentId || !topicId) continue
      const key = `${studentId}:${topicId}`
      const bucket = detailAttempts[key] ?? []
      if (bucket.length >= 20) continue
      bucket.push({
        id: String(attempt.id),
        questionText: typeof attempt.question === 'object' ? (attempt.question?.text ?? '') : '',
        response: attempt.response ?? '',
        isCorrect: Boolean(attempt.isCorrect),
        attemptedAt: attempt.attemptedAt ?? '',
      })
      detailAttempts[key] = bucket
    }
  }

  const totalAttempts = report.students.reduce((n, s) => n + s.attempts, 0)
  const atRiskCount = report.students.filter((s) => s.flags.length > 0).length
  const assignHref = `/portal/assignments?new=1&classId=${encodeURIComponent(classId)}`

  return (
    <div>
      <PageHeader
        title={klass.name}
        description={
          teacherNames.length > 0
            ? `Taught by ${teacherNames.join(', ')} · ${report.students.length} ${report.students.length === 1 ? 'student' : 'students'}`
            : `${report.students.length} ${report.students.length === 1 ? 'student' : 'students'}`
        }
        breadcrumbs={[
          { label: 'Classes', href: '/portal/classes' },
          { label: klass.name },
        ]}
        action={
          <Link href={assignHref} className={cn(buttonVariants())}>
            Create assignment
          </Link>
        }
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <StatCard title="Students" value={report.students.length} icon={Users} />
        <StatCard title="Attempts" value={totalAttempts} icon={ClipboardList} description="All attempts by students in this class." />
        <StatCard
          title="At-risk students"
          value={atRiskCount}
          icon={AlertTriangle}
          description={atRiskCount === 0 ? 'No students flagged right now.' : 'See flags on the Students tab.'}
        />
      </div>

      <Tabs defaultValue="heatmap">
        <div className="max-w-full overflow-x-auto">
          <TabsList>
            <TabsTrigger value="heatmap">Heatmap</TabsTrigger>
            <TabsTrigger value="students">Students</TabsTrigger>
            <TabsTrigger value="assignments">Assignments</TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="heatmap" className="mt-4">
          {report.students.length === 0 ? (
            <EmptyState
              icon={Users}
              title="No students in this class yet"
              description="Invite students to this class and their topic mastery will appear here, one row per student."
              actionLabel="Go to Students & invites"
              actionHref="/portal/students"
            />
          ) : report.topics.length === 0 ? (
            <EmptyState
              icon={Users}
              title="No topics yet"
              description="Topics appear here once curriculum content has been added."
            />
          ) : (
            <>
              <p className="text-muted-foreground mb-3 text-sm">
                Each cell shows mastery as a percentage and a band. A dash means fewer than 3 attempts on that
                topic. Select a cell to see that student&apos;s attempts on the topic.
              </p>
              <HeatmapGrid
                students={report.students}
                topics={report.topics}
                classId={classId}
                detailAttempts={detailAttempts}
              />
            </>
          )}
        </TabsContent>

        <TabsContent value="students" className="mt-4">
          {report.students.length === 0 ? (
            <EmptyState
              icon={Users}
              title="No students in this class yet"
              description="Invite students to this class to see their roster, progress and at-risk flags here."
              actionLabel="Go to Students & invites"
              actionHref="/portal/students"
            />
          ) : (
            <ul className="space-y-3">
              {report.students.map((student) => (
                <li key={student.id}>
                  <Card className="py-4">
                    <CardContent className="flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0">
                        <Link
                          href={`/portal/students/${student.id}`}
                          className="font-medium underline-offset-2 hover:underline"
                        >
                          {student.name}
                        </Link>
                        <p className="text-muted-foreground text-sm tnum">
                          {student.email} · {student.status} · {student.attempts}{' '}
                          {student.attempts === 1 ? 'attempt' : 'attempts'}
                          {student.accuracy === null ? '' : ` · ${Math.round(student.accuracy * 100)}% accuracy`}
                          {student.lastActivityAt ? ` · last active ${formatDate(student.lastActivityAt)}` : ''}
                        </p>
                        {student.flags.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {student.flags.map((flag) => (
                              <Badge key={flag.type} variant="destructive">
                                {flag.detail}
                              </Badge>
                            ))}
                          </div>
                        )}
                      </div>
                      <Link
                        href={assignHref}
                        className={cn(buttonVariants({ variant: 'outline', size: 'sm' }))}
                      >
                        Assign
                      </Link>
                    </CardContent>
                  </Card>
                </li>
              ))}
            </ul>
          )}
        </TabsContent>

        <TabsContent value="assignments" className="mt-4">
          {assignments.length === 0 ? (
            <EmptyState
              icon={ClipboardList}
              title="No assignments for this class yet"
              description="Create an assignment for this class from the Assignments page, or use the button above."
              actionLabel="Create assignment"
              actionHref={assignHref}
            />
          ) : (
            <ul className="space-y-4">
              {assignments.map((assignment: any) => {
                const assignmentId = String(assignment.id)
                return (
                  <li key={assignmentId}>
                    <Card>
                      <CardHeader>
                        <CardTitle>{assignment.title}</CardTitle>
                        <p className="text-muted-foreground text-sm">
                          {assignment.type} · due {formatDate(assignment.dueAt)} · {assignment.status}
                        </p>
                      </CardHeader>
                      <CardContent>
                        {report.students.length === 0 ? (
                          <p className="text-muted-foreground text-sm">No students in this class yet.</p>
                        ) : (
                          <div className="overflow-x-auto">
                            <table className="w-full min-w-[420px] text-left text-sm">
                              <thead>
                                <tr className="border-b">
                                  <th className="py-1 pr-3 font-medium">Student</th>
                                  <th className="py-1 pr-3 font-medium">Status</th>
                                  <th className="py-1 font-medium">Score</th>
                                </tr>
                              </thead>
                              <tbody>
                                {report.students.map((student) => {
                                  const entry = student.assignments.find((a) => a.id === assignmentId)
                                  const status = entry?.status ?? 'not started'
                                  return (
                                    <tr key={student.id} className="border-b last:border-0">
                                      <td className="py-2 pr-3">
                                        <Link
                                          href={`/portal/students/${student.id}`}
                                          className="underline-offset-2 hover:underline"
                                        >
                                          {student.name}
                                        </Link>
                                      </td>
                                      <td className="py-2 pr-3">
                                        <Badge variant={ASSIGNMENT_STATUS_VARIANT[status] ?? 'secondary'}>{status}</Badge>
                                      </td>
                                      <td className="py-2 tnum">
                                        {entry?.scorePercent === null || entry?.scorePercent === undefined
                                          ? '—'
                                          : `${entry.scorePercent}%`}
                                      </td>
                                    </tr>
                                  )
                                })}
                              </tbody>
                            </table>
                          </div>
                        )}
                        <p className="text-muted-foreground mt-3 text-xs">
                          Assignment details are read-only here; creation lives on the Assignments page.
                        </p>
                      </CardContent>
                    </Card>
                  </li>
                )
              })}
            </ul>
          )}
        </TabsContent>
      </Tabs>
    </div>
  )
}
