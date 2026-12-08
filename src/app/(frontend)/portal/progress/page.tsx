import Link from 'next/link'

import { getSessionUser } from '@/lib/auth'
import { formatDate } from '@/lib/format-date'
import { getPayloadClient } from '@/lib/payload'
import { idOf } from '@/lib/access-rules'
import { loadPortalReport } from '@/lib/portal-report'
import { calculateMastery, type MasteryLabel } from '@/lib/mastery'
import { PageHeader } from '@/components/app/PageHeader'
import { buttonVariants } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { ProgressMasteryTable, type ProgressMasteryRow } from '@/components/portal/progress-mastery-table'
import { cn } from '@/lib/utils'

export const dynamic = 'force-dynamic'

const selectClass =
  'border-input bg-background flex h-11 w-full min-w-0 rounded-md border px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'

/** A `YYYY-MM-DD` query value, or null when absent/invalid. */
function parseDateParam(value: string | undefined): number | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  const time = Date.parse(value)
  return Number.isNaN(time) ? null : time
}

/**
 * Class progress as per-student-per-topic rows on DataTable
 * (search, sort, pagination, CSV export). Class and topic
 * filters scope the report on the server; the date-range filter
 * re-derives mastery and attempt counts from attempts inside
 * the range, using the same `calculateMastery` the report uses,
 * so the numbers always describe the selected period. With no
 * date range the rows are the report's all-time per-topic data.
 * The heatmap itself lives on each class page.
 */
export default async function ProgressPage({
  searchParams,
}: {
  searchParams: Promise<{ classId?: string; topicId?: string; from?: string; to?: string }>
}) {
  const params = await searchParams
  const user = await getSessionUser()
  if (!user || !user.organizationId) return null
  const payload = await getPayloadClient()
  const report = await loadPortalReport(payload, {
    organizationId: user.organizationId,
    teacherId: user.role === 'teacher' ? user.id : null,
    classId: params.classId,
    topicId: params.topicId,
  })

  let fromTime = parseDateParam(params.from)
  let toTime = parseDateParam(params.to)
  if (toTime !== null) toTime += 24 * 60 * 60 * 1000 // `to` is inclusive: end of that day
  if (fromTime !== null && toTime !== null && fromTime > toTime) {
    const swapped = fromTime
    fromTime = toTime
    toTime = swapped
  }
  const rangeActive = fromTime !== null || toTime !== null

  // Attempts inside the selected range, for the students in scope
  // only. Skipped entirely when no date range is selected.
  const attemptsByStudent = new Map<string, any[]>()
  if (rangeActive && report.students.length > 0) {
    const studentIds = report.students.map((s) => s.id)
    const attempts: any[] = (
      await payload.find({
        collection: 'attempts',
        where: { user: { in: studentIds } },
        sort: '-attemptedAt',
        limit: 2000,
        depth: 1,
        overrideAccess: true,
      })
    ).docs
    for (const attempt of attempts) {
      const attemptedAt = new Date(attempt.attemptedAt).getTime()
      if (fromTime !== null && attemptedAt < fromTime) continue
      if (toTime !== null && attemptedAt >= toTime) continue
      const sid = idOf(attempt.user) ?? String(attempt.user)
      const list = attemptsByStudent.get(sid) ?? []
      list.push(attempt)
      attemptsByStudent.set(sid, list)
    }
  }

  const classByName = new Map<string, { id: string; name: string }>()
  for (const klass of report.classes) {
    if (!classByName.has(klass.name)) classByName.set(klass.name, klass)
  }

  const rows: ProgressMasteryRow[] = report.students.flatMap((student) => {
    const classes = student.classes
      .map((name) => classByName.get(name))
      .filter((c): c is { id: string; name: string } => Boolean(c))
      .filter((c, i, all) => all.findIndex((x) => x.id === c.id) === i)
    const inRange = attemptsByStudent.get(student.id) ?? []
    const lastInRange = inRange[0]?.attemptedAt ?? null
    return report.topics.map((topic) => {
      if (rangeActive) {
        const scoped = inRange.filter((a) => idOf(a.question?.topic) === topic.id)
        const calc = calculateMastery(
          scoped.map((a) => ({ isCorrect: Boolean(a.isCorrect), attemptedAt: a.attemptedAt })),
        )
        return {
          id: `${student.id}-${topic.id}`,
          studentId: student.id,
          studentName: student.name,
          studentEmail: student.email,
          classes,
          topicId: topic.id,
          topicName: topic.name,
          subjectName: topic.subjectName,
          label: calc.label,
          mastery: calc.mastery,
          attemptCount: calc.attemptCount,
          lastActivityLabel: formatDate(lastInRange),
        }
      }
      const cell = student.perTopic.find((c) => c.topicId === topic.id)
      return {
        id: `${student.id}-${topic.id}`,
        studentId: student.id,
        studentName: student.name,
        studentEmail: student.email,
        classes,
        topicId: topic.id,
        topicName: topic.name,
        subjectName: topic.subjectName,
        label: (cell?.label ?? 'Insufficient data') as MasteryLabel,
        mastery: cell?.mastery ?? null,
        attemptCount: cell?.attemptCount ?? 0,
        lastActivityLabel: formatDate(student.lastActivityAt),
      }
    })
  })

  const rangeDescription = rangeActive
    ? `Mastery and attempts reflect ${fromTime !== null ? formatDate(new Date(fromTime)) : 'the start'} – ${toTime !== null ? formatDate(new Date(toTime - 1)) : 'today'}.`
    : 'All-time mastery and attempts per student and topic.'

  const filters = (
    <form method="get" className="flex flex-wrap items-end gap-3">
      <div className="grid min-w-0 flex-1 gap-1.5 sm:flex-none">
        <Label htmlFor="progress-class">Class</Label>
        <select id="progress-class" name="classId" defaultValue={params.classId ?? ''} className={selectClass}>
          <option value="">All classes</option>
          {report.classes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>
      <div className="grid min-w-0 flex-1 gap-1.5 sm:flex-none">
        <Label htmlFor="progress-topic">Topic</Label>
        <select id="progress-topic" name="topicId" defaultValue={params.topicId ?? ''} className={selectClass}>
          <option value="">All topics</option>
          {report.topics.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
              {t.subjectName ? ` — ${t.subjectName}` : ''}
            </option>
          ))}
        </select>
      </div>
      <div className="grid min-w-0 flex-1 gap-1.5 sm:flex-none">
        <Label htmlFor="progress-from">From</Label>
        <input
          id="progress-from"
          type="date"
          name="from"
          defaultValue={params.from ?? ''}
          className={selectClass}
        />
      </div>
      <div className="grid min-w-0 flex-1 gap-1.5 sm:flex-none">
        <Label htmlFor="progress-to">To</Label>
        <input id="progress-to" type="date" name="to" defaultValue={params.to ?? ''} className={selectClass} />
      </div>
      <button type="submit" className={cn(buttonVariants(), 'min-h-11')}>
        Filter
      </button>
      <Link href="/portal/progress" className={cn(buttonVariants({ variant: 'outline' }), 'min-h-11')}>
        Clear
      </Link>
    </form>
  )

  return (
    <div>
      <PageHeader
        title="Class progress"
        description={`${rangeDescription} The heatmap for a class lives on its class page.`}
        breadcrumbs={[
          { label: 'Needs attention', href: '/portal' },
          { label: 'Class progress' },
        ]}
        action={
          <Link href="/portal/classes" className={cn(buttonVariants({ variant: 'outline' }), 'min-h-11')}>
            View classes & heatmaps
          </Link>
        }
      />
      <ProgressMasteryTable rows={rows} filters={filters} />
    </div>
  )
}
