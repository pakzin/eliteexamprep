import Link from 'next/link'
import { getSessionUser } from '@/lib/auth'
import { formatDateTime } from '@/lib/format-date'
import { getPayloadClient } from '@/lib/payload'
import { idOf } from '@/lib/access-rules'
import { loadPortalReport } from '@/lib/portal-report'
import { MathText } from '@/components/MathText'

export const dynamic = 'force-dynamic'

const CELL_STYLES: Record<string, string> = {
  'Insufficient data': 'bg-slate-100 text-slate-500',
  Weak: 'bg-red-100 text-red-800',
  Developing: 'bg-amber-100 text-amber-800',
  Secure: 'bg-emerald-100 text-emerald-800',
}

/**
 * Class progress heatmap: students as rows, topics as columns,
 * cells coloured by mastery band (grey = insufficient data, with
 * the band as text too — colour is never the only signal). Click
 * a cell to see that student's attempts on that topic. Sticky
 * first column, horizontal scroll, usable with 60 students.
 * Filters and the CSV export are kept from the previous view.
 */
export default async function ProgressPage({
  searchParams,
}: {
  searchParams: Promise<{ classId?: string; topicId?: string; studentId?: string; detailTopicId?: string }>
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

  const csvHref = `/api/app/progress?format=csv${params.classId ? `&classId=${params.classId}` : ''}${params.topicId ? `&topicId=${params.topicId}` : ''}`

  // Cell detail: the selected student's attempts on the selected topic.
  let detailAttempts: any[] = []
  let detailStudent: { name: string } | null = null
  let detailTopicName = ''
  if (params.studentId && params.detailTopicId) {
    detailAttempts = (
      await payload.find({
        collection: 'attempts',
        where: { user: { equals: params.studentId } },
        sort: '-attemptedAt',
        limit: 200,
        depth: 1,
        overrideAccess: true,
      })
    ).docs.filter((a: any) => idOf(a.question?.topic) === params.detailTopicId)
    const stu = report.students.find((s) => s.id === params.studentId)
    detailStudent = stu ? { name: stu.name } : null
    detailTopicName = report.topics.find((t) => t.id === params.detailTopicId)?.name ?? ''
  }

  const baseQuery = `${params.classId ? `classId=${params.classId}&` : ''}${params.topicId ? `topicId=${params.topicId}&` : ''}`

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Class progress</h1>
        <a href={csvHref} className="min-h-[44px] rounded-md bg-white px-3 py-1.5 text-sm ring-1 ring-slate-300">
          Export CSV
        </a>
      </div>
      <form method="get" className="mt-4 flex flex-wrap gap-3">
        <label className="text-sm">
          Class{' '}
          <select name="classId" defaultValue={params.classId ?? ''} className="rounded-md bg-white px-2 py-1.5 ring-1 ring-slate-300">
            <option value="">All classes</option>
            {report.classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          Topic{' '}
          <select name="topicId" defaultValue={params.topicId ?? ''} className="rounded-md bg-white px-2 py-1.5 ring-1 ring-slate-300">
            <option value="">All topics</option>
            {report.topics.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
                {t.subjectName ? ` — ${t.subjectName}` : ''}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className="min-h-[44px] rounded-md bg-indigo-600 px-3 py-1.5 text-sm text-white">
          Filter
        </button>
        <Link href="/portal/progress" className="rounded-md bg-white px-3 py-1.5 text-sm ring-1 ring-slate-300">
          Clear
        </Link>
      </form>

      {report.students.length === 0 ? (
        <p className="mt-4 text-sm text-slate-500">No students in scope yet.</p>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[720px] border-separate border-spacing-0 text-left text-sm">
            <thead>
              <tr>
                <th className="sticky left-0 z-10 border-b bg-slate-50 px-3 py-2">Student</th>
                {report.topics.map((t) => (
                  <th key={t.id} className="min-w-[110px] border-b bg-slate-50 px-2 py-2">
                    {t.name}
                    {t.subjectName ? <span className="block text-xs font-normal text-slate-500">{t.subjectName}</span> : null}
                  </th>
                ))}
                <th className="border-b bg-slate-50 px-3 py-2">Flags</th>
              </tr>
            </thead>
            <tbody>
              {report.students.map((row) => (
                <tr key={row.id} className="border-b">
                  <td className="sticky left-0 z-10 border-b bg-white px-3 py-2">
                    <strong>{row.name}</strong>
                    <br />
                    <span className="text-slate-500">
                      {row.attempts} attempts · {row.accuracy === null ? '—' : `${Math.round(row.accuracy * 100)}%`}
                    </span>
                  </td>
                  {row.perTopic.map((cell) => (
                    <td key={cell.topicId} className="border-b px-1 py-1">
                      <Link
                        href={`/portal/progress?${baseQuery}studentId=${row.id}&detailTopicId=${cell.topicId}`}
                        aria-label={`${row.name}, ${cell.topicName}: ${cell.label}, ${cell.attemptCount} attempts`}
                        className={`block min-h-[44px] rounded-md px-2 py-2 text-center font-medium ${CELL_STYLES[cell.label] ?? CELL_STYLES['Insufficient data']}`}
                      >
                        {cell.label === 'Insufficient data' ? 'No data' : cell.label} ({cell.attemptCount})
                      </Link>
                    </td>
                  ))}
                  <td className="border-b px-3 py-2">
                    {row.flags.length === 0 ? (
                      <span className="text-slate-400">—</span>
                    ) : (
                      <ul className="space-y-1">
                        {row.flags.map((f) => (
                          <li key={f.type}>
                            <span className="rounded-full bg-red-50 px-2 py-0.5 text-xs text-red-700 ring-1 ring-red-200">{f.detail}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {params.studentId && params.detailTopicId && (
        <section className="mt-8" aria-label="Cell detail">
          <h2 className="text-lg font-semibold">
            {detailStudent?.name ?? 'Student'} — {detailTopicName}: attempts
          </h2>
          {detailAttempts.length === 0 ? (
            <p className="mt-2 text-sm text-slate-500">No attempts on this topic yet.</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {detailAttempts.map((a: any) => (
                <li key={String(a.id)} className="rounded-lg bg-white px-4 py-3 ring-1 ring-slate-200">
                  <MathText text={typeof a.question === 'object' ? (a.question?.text ?? '') : ''} />
                  <p className="mt-1 text-sm text-slate-500">
                    {a.isCorrect ? 'Correct' : 'Incorrect'} · answer: <MathText text={a.response} /> · {formatDateTime(a.attemptedAt)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  )
}
