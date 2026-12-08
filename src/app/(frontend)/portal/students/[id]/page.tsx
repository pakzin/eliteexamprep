import Link from 'next/link'
import { notFound } from 'next/navigation'
import { AlertTriangle, ClipboardList, History, Inbox, LineChart as LineChartIcon, NotebookPen } from 'lucide-react'

import { MasteryBadge } from '@/components/MasteryBadge'
import { MathText } from '@/components/MathText'
import { PageHeader } from '@/components/app/PageHeader'
import { StatCard } from '@/components/app/StatCard'
import { EmptyState } from '@/components/app/States'
import { Badge } from '@/components/ui/badge'
import { buttonVariants } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { getSessionUser } from '@/lib/auth'
import { formatDate, formatDateTime, mondayOfWeek } from '@/lib/format-date'
import { getPayloadClient } from '@/lib/payload'
import { idOf } from '@/lib/access-rules'
import { assignmentStatusForStudent } from '@/lib/assignments'
import { flagAtRisk } from '@/lib/at-risk'
import { calculateMastery, recencyWeightedAccuracy } from '@/lib/mastery'
import { computeMistakes } from '@/lib/mistakes'
import { cn } from '@/lib/utils'
import {
  StudentProfileMasteryChart,
  type MasteryOverTimePoint,
} from '@/components/portal/student-profile-mastery-chart'
import { StudentProfileNotesForm } from '@/components/portal/student-profile-notes-form'

export const dynamic = 'force-dynamic'

const ASSIGNMENT_STATUS_VARIANT: Record<string, 'secondary' | 'warning' | 'success' | 'destructive'> = {
  'not started': 'secondary',
  'in progress': 'warning',
  completed: 'success',
  late: 'destructive',
}

const ASSIGNMENT_TYPE_LABEL: Record<string, string> = {
  topicPractice: 'Topic practice',
  quiz: 'Quiz',
  studyItem: 'Study item',
}

/**
 * Student profile for staff. Scope is enforced server-side: the
 * student must belong to the actor's organisation, and a teacher
 * must share at least one class with the student. Anything else
 * 404s and leaks nothing — including the private teacher notes,
 * which are only read after the scope check and only ever shown
 * on this staff-only page (the portal layout already redirects
 * students away; the role check below re-verifies it).
 */
export default async function StudentProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id: studentId } = await params
  const user = await getSessionUser()
  if (!user || !user.organizationId || (user.role !== 'orgAdmin' && user.role !== 'teacher')) return null
  const payload = await getPayloadClient()

  const student: any = await payload
    .findByID({ collection: 'users', id: studentId, depth: 0, overrideAccess: true })
    .catch(() => null)
  if (!student || student.role !== 'student' || idOf(student.organization) !== user.organizationId) notFound()

  // Classes the student belongs to (this organisation only).
  const studentClasses: any[] = (
    await payload.find({
      collection: 'classes',
      where: {
        and: [{ organization: { equals: user.organizationId } }, { students: { contains: studentId } }],
      },
      limit: 100,
      depth: 0,
      overrideAccess: true,
    })
  ).docs
  const studentClassIds = studentClasses.map((c) => String(c.id))

  if (user.role === 'teacher') {
    const myClasses: any[] = (
      await payload.find({
        collection: 'classes',
        where: { teachers: { contains: user.id } },
        limit: 100,
        depth: 0,
        overrideAccess: true,
      })
    ).docs
    const myClassIds = new Set(myClasses.map((c) => String(c.id)))
    if (!studentClassIds.some((id) => myClassIds.has(id))) notFound()
  }

  const attempts: any[] = (
    await payload.find({
      collection: 'attempts',
      where: { user: { equals: studentId } },
      sort: '-attemptedAt',
      limit: 1000,
      depth: 1,
      overrideAccess: true,
    })
  ).docs

  const [recentSessions, allSessions, quizAttempts, completions] = await Promise.all([
    payload.find({
      collection: 'practiceSessions',
      where: { student: { equals: studentId } },
      sort: '-startedAt',
      limit: 10,
      depth: 1,
      overrideAccess: true,
    }),
    payload.find({
      collection: 'practiceSessions',
      where: { student: { equals: studentId } },
      limit: 500,
      depth: 0,
      overrideAccess: true,
    }),
    payload.find({
      collection: 'quizAttempts',
      where: { user: { equals: studentId } },
      sort: '-attemptedAt',
      limit: 500,
      depth: 0,
      overrideAccess: true,
    }),
    payload.find({
      collection: 'completions',
      where: { user: { equals: studentId } },
      limit: 500,
      depth: 0,
      overrideAccess: true,
    }),
  ])

  const assignments: any[] =
    studentClassIds.length > 0
      ? (
          await payload.find({
            collection: 'assignments',
            where: {
              and: [{ organization: { equals: user.organizationId } }, { class: { in: studentClassIds } }],
            },
            sort: '-dueAt',
            limit: 100,
            depth: 1,
            overrideAccess: true,
          })
        ).docs
      : []

  // Mastery by topic, computed from the student's own attempts
  // (the same recency-weighted calculation as the portal report).
  const questionById = new Map<string, any>()
  for (const attempt of attempts) {
    if (typeof attempt.question === 'object' && attempt.question) {
      questionById.set(String(attempt.question.id), attempt.question)
    }
  }
  const attemptsByTopic = new Map<string, { name: string; subjectName: string; attempts: { isCorrect: boolean; attemptedAt: string }[] }>()
  for (const attempt of attempts) {
    const question = typeof attempt.question === 'object' ? attempt.question : null
    const topicId = idOf(question?.topic)
    if (!topicId) continue
    const topic = typeof question?.topic === 'object' ? question.topic : null
    const entry = attemptsByTopic.get(topicId) ?? {
      name: topic?.name ?? 'Topic',
      subjectName: typeof topic?.subject === 'object' ? (topic.subject?.name ?? '') : '',
      attempts: [] as { isCorrect: boolean; attemptedAt: string }[],
    }
    entry.attempts.push({ isCorrect: Boolean(attempt.isCorrect), attemptedAt: attempt.attemptedAt })
    attemptsByTopic.set(topicId, entry)
  }
  const masteryRows = [...attemptsByTopic.entries()]
    .map(([topicId, entry]) => ({ topicId, ...entry, ...calculateMastery(entry.attempts) }))
    .sort((a, b) => (a.mastery ?? -1) - (b.mastery ?? -1) || a.name.localeCompare(b.name))

  // Mastery over time: weekly accuracy plus cumulative
  // recency-weighted mastery, bucketed by Monday weeks in
  // Asia/Karachi (the display timezone — see mondayOfWeek).
  const weeklyPoints: MasteryOverTimePoint[] = []
  {
    const ascending = [...attempts].sort(
      (a, b) => new Date(a.attemptedAt).getTime() - new Date(b.attemptedAt).getTime(),
    )
    const buckets = new Map<string, { label: string; correct: number; total: number; mastery: number | null }>()
    const seen: { isCorrect: boolean; attemptedAt: string }[] = []
    for (const attempt of ascending) {
      const { key, label } = mondayOfWeek(attempt.attemptedAt)
      if (!key) continue
      seen.push({ isCorrect: Boolean(attempt.isCorrect), attemptedAt: attempt.attemptedAt })
      const bucket = buckets.get(key) ?? { label, correct: 0, total: 0, mastery: null }
      bucket.total += 1
      if (attempt.isCorrect) bucket.correct += 1
      const mastery = recencyWeightedAccuracy(seen)
      bucket.mastery = mastery === null ? null : Math.round(mastery * 100)
      buckets.set(key, bucket)
    }
    for (const bucket of buckets.values()) {
      weeklyPoints.push({
        week: bucket.label,
        accuracy: bucket.total > 0 ? Math.round((bucket.correct / bucket.total) * 100) : 0,
        mastery: bucket.mastery,
        attempts: bucket.total,
      })
    }
  }

  // Open mistakes: latest wrong answer, not yet resolved by two
  // correct answers since (computeMistakes, as on /app/mistakes).
  const mistakeEntries = computeMistakes(
    attempts.map((a) => ({
      questionId: idOf(a.question) ?? '',
      isCorrect: Boolean(a.isCorrect),
      attemptedAt: a.attemptedAt,
      response: a.response,
    })),
  ).filter((e) => !e.resolved)

  const accuracy = attempts.length > 0 ? attempts.filter((a) => a.isCorrect).length / attempts.length : null
  const lastActivityAt = attempts[0]?.attemptedAt ?? null

  // Assignment history with per-assignment status and score.
  const assignmentRows = assignments.map((assignment: any) => {
    const quizId = idOf(assignment.quiz)
    const studyId = idOf(assignment.studyItem)
    const status = assignmentStatusForStudent({
      assignment: { type: assignment.type, dueAt: assignment.dueAt },
      sessions: (allSessions.docs as any[])
        .filter((s) => idOf(s.assignment) === String(assignment.id))
        .map((s) => ({ status: s.status, completedAt: s.completedAt ?? null, score: s.score ?? 0, maxScore: s.maxScore ?? 0 })),
      quizAttempts: (quizAttempts.docs as any[])
        .filter((q) => quizId && idOf(q.content) === quizId)
        .map((q) => ({ attemptedAt: q.attemptedAt, score: q.score, total: q.total })),
      completions: (completions.docs as any[])
        .filter((c) => studyId && idOf(c.content) === studyId)
        .map((c) => ({ completedAt: c.completedAt })),
    })
    const topicNames = Array.isArray(assignment.topics)
      ? assignment.topics.map((t: unknown) => (typeof t === 'object' ? (t as { name?: string })?.name : null)).filter(Boolean)
      : []
    const target =
      assignment.type === 'topicPractice'
        ? topicNames.join(', ')
        : typeof (assignment.quiz ?? assignment.studyItem) === 'object'
          ? ((assignment.quiz ?? assignment.studyItem)?.title ?? '')
          : ''
    return {
      id: String(assignment.id),
      title: assignment.title,
      type: assignment.type as string,
      target,
      dueAt: assignment.dueAt,
      className: typeof assignment.class === 'object' ? (assignment.class?.name ?? '') : '',
      ...status,
    }
  })
  const overdueCount = assignmentRows.filter((a) => a.status === 'late').length
  const flags = flagAtRisk({
    lastActivityAt,
    attempts: attempts.map((a) => ({ isCorrect: Boolean(a.isCorrect), attemptedAt: a.attemptedAt })),
    overdueAssignmentCount: overdueCount,
  })

  return (
    <div>
      <PageHeader
        title={student.name}
        description={`${student.email} · ${student.status}${student.examDate ? ` · exam ${formatDate(student.examDate)}` : ''}${studentClasses.length > 0 ? ` · ${studentClasses.map((c) => c.name).join(', ')}` : ''}`}
        breadcrumbs={[
          { label: 'Students', href: '/portal/students' },
          { label: student.name },
        ]}
        action={
          <Link href="/portal/students" className={cn(buttonVariants({ variant: 'outline' }))}>
            All students
          </Link>
        }
      />

      {flags.length > 0 && (
        <div className="mb-6 flex flex-wrap gap-1.5" aria-label="At-risk flags">
          {flags.map((flag) => (
            <Badge key={flag.type} variant="destructive">
              <AlertTriangle aria-hidden="true" /> {flag.detail}
            </Badge>
          ))}
        </div>
      )}

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard title="Attempts" value={attempts.length} icon={ClipboardList} />
        <StatCard
          title="Accuracy"
          value={accuracy === null ? '—' : `${Math.round(accuracy * 100)}%`}
          description={lastActivityAt ? `Last active ${formatDate(lastActivityAt)}.` : 'No attempts yet.'}
        />
        <StatCard title="Open mistakes" value={mistakeEntries.length} icon={Inbox} description="Wrong answers not yet resolved by two correct answers." />
        <StatCard title="Assignments" value={assignments.length} icon={History} description={overdueCount > 0 ? `${overdueCount} overdue.` : 'None overdue.'} />
      </div>

      <section aria-label="Mastery by topic" className="mb-8">
        <h2 className="mb-3 text-lg font-semibold">Mastery by topic</h2>
        {masteryRows.length === 0 ? (
          <EmptyState
            icon={Inbox}
            title="No attempts yet"
            description="This student has not answered any questions yet, so there is no topic mastery to show."
          />
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {masteryRows.map((row) => (
              <li key={row.topicId}>
                <Card className="py-4">
                  <CardContent className="flex flex-col gap-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold">{row.name}</p>
                        {row.subjectName && <p className="text-muted-foreground text-xs">{row.subjectName}</p>}
                      </div>
                      <MasteryBadge label={row.label} />
                    </div>
                    <p className="text-muted-foreground text-xs tnum">
                      {row.attemptCount} {row.attemptCount === 1 ? 'attempt' : 'attempts'}
                      {row.label === 'Insufficient data'
                        ? ` · answer ${3 - row.attemptCount} more to unlock mastery`
                        : row.mastery !== null
                          ? ` · ${Math.round(row.mastery * 100)}% mastery`
                          : ''}
                    </p>
                  </CardContent>
                </Card>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label="Mastery over time" className="mb-8">
        <Card>
          <CardHeader>
            <CardTitle>Mastery over time</CardTitle>
            <p className="text-muted-foreground text-sm">
              Weekly accuracy and cumulative mastery, from this student&apos;s attempts.
            </p>
          </CardHeader>
          <CardContent>
            {weeklyPoints.length === 0 ? (
              <EmptyState
                icon={LineChartIcon}
                title="No attempts yet"
                description="Once this student starts practising, weekly accuracy and mastery will chart here."
              />
            ) : (
              <>
                <StudentProfileMasteryChart points={weeklyPoints} />
                <p className="text-muted-foreground mt-2 text-xs">
                  Solid line: weekly accuracy. Dashed line: cumulative mastery up to that week.
                </p>
              </>
            )}
          </CardContent>
        </Card>
      </section>

      <section aria-label="Recent sessions" className="mb-8">
        <h2 className="mb-3 text-lg font-semibold">Recent sessions</h2>
        {(recentSessions.docs as any[]).length === 0 ? (
          <EmptyState
            icon={History}
            title="No practice sessions yet"
            description="This student has not started a practice session yet."
          />
        ) : (
          <ul className="space-y-3">
            {(recentSessions.docs as any[]).map((session: any) => {
              const maxScore = session.maxScore ?? 0
              const percent = maxScore > 0 ? Math.round(((session.score ?? 0) / maxScore) * 100) : null
              return (
                <li key={String(session.id)}>
                  <Card className="py-4">
                    <CardContent className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="font-medium">
                          {typeof session.subject === 'object' ? (session.subject?.name ?? 'Practice') : 'Practice'} ·{' '}
                          {session.mode}
                        </p>
                        <p className="text-muted-foreground text-sm tnum">
                          {formatDateTime(session.startedAt)} · {session.status}
                          {percent !== null ? ` · ${percent}%` : ''}
                        </p>
                      </div>
                      <Badge variant={session.status === 'completed' ? 'success' : 'secondary'}>{session.status}</Badge>
                    </CardContent>
                  </Card>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <section aria-label="Open mistakes" className="mb-8">
        <h2 className="mb-3 text-lg font-semibold">Open mistakes</h2>
        {mistakeEntries.length === 0 ? (
          <EmptyState
            icon={Inbox}
            title="No open mistakes"
            description="Nothing is currently outstanding: either this student has no wrong answers, or every mistake has been resolved by two correct answers since."
          />
        ) : (
          <ul className="space-y-3">
            {mistakeEntries.map((entry) => {
              const question = questionById.get(entry.questionId)
              return (
                <li key={entry.questionId}>
                  <Card className="py-4">
                    <CardContent>
                      {question ? (
                        <MathText text={question.text ?? ''} />
                      ) : (
                        <p className="text-muted-foreground text-sm">Question no longer available.</p>
                      )}
                      <p className="text-muted-foreground mt-2 text-sm tnum">
                        Last wrong {formatDateTime(entry.latestWrongAt)} · answered correctly{' '}
                        {entry.correctAfterWrong} {entry.correctAfterWrong === 1 ? 'time' : 'times'} since ·{' '}
                        {entry.totalAttempts} {entry.totalAttempts === 1 ? 'attempt' : 'attempts'} in total
                      </p>
                    </CardContent>
                  </Card>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <section aria-label="Assignment history" className="mb-8">
        <h2 className="mb-3 text-lg font-semibold">Assignment history</h2>
        {assignmentRows.length === 0 ? (
          <EmptyState
            icon={ClipboardList}
            title="No assignments yet"
            description="This student has no assignments in their classes yet."
          />
        ) : (
          <Card>
            <CardContent className="overflow-x-auto px-0 sm:px-6">
              <table className="w-full min-w-[520px] text-left text-sm">
                <thead>
                  <tr className="border-b">
                    <th className="px-4 py-2 font-medium sm:px-0">Assignment</th>
                    <th className="px-3 py-2 font-medium">Due</th>
                    <th className="px-3 py-2 font-medium">Status</th>
                    <th className="px-3 py-2 font-medium">Score</th>
                  </tr>
                </thead>
                <tbody>
                  {assignmentRows.map((row) => (
                    <tr key={row.id} className="border-b last:border-0">
                      <td className="px-4 py-2 sm:px-0">
                        <p className="font-medium">{row.title}</p>
                        <p className="text-muted-foreground text-xs">
                          {ASSIGNMENT_TYPE_LABEL[row.type] ?? row.type}
                          {row.target ? ` · ${row.target}` : ''}
                          {row.className ? ` · ${row.className}` : ''}
                        </p>
                      </td>
                      <td className="px-3 py-2 tnum">{formatDate(row.dueAt)}</td>
                      <td className="px-3 py-2">
                        <Badge variant={ASSIGNMENT_STATUS_VARIANT[row.status] ?? 'secondary'}>{row.status}</Badge>
                      </td>
                      <td className="px-3 py-2 tnum">{row.scorePercent === null ? '—' : `${row.scorePercent}%`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        )}
      </section>

      <section aria-label="Teacher notes">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <NotebookPen className="size-4" aria-hidden="true" /> Teacher notes
            </CardTitle>
            <p className="text-muted-foreground text-sm">
              Private notes for staff in this organisation. They are never shown to the student.
            </p>
          </CardHeader>
          <CardContent>
            <StudentProfileNotesForm studentId={studentId} initialNotes={student.teacherNotes ?? ''} />
          </CardContent>
        </Card>
      </section>
    </div>
  )
}
