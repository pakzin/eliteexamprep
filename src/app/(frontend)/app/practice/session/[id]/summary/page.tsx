import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getSessionUser } from '@/lib/auth'
import { getPayloadClient } from '@/lib/payload'
import { idOf } from '@/lib/access-rules'
import { formatDateTime } from '@/lib/format-date'
import { parseSessionAnswers } from '@/lib/sessions'
import { MathText } from '@/components/MathText'
import { StartSessionButton } from '@/components/StartSessionButton'

export const dynamic = 'force-dynamic'

export default async function SessionSummaryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await getSessionUser()
  if (!user || !user.organizationId) return null
  const payload = await getPayloadClient()
  const session: any = await payload
    .findByID({ collection: 'practiceSessions', id, depth: 2, overrideAccess: true })
    .catch(() => null)
  if (!session || idOf(session.student) !== user.id) notFound()

  const questionIds: string[] = Array.isArray(session.questionIds) ? session.questionIds : []
  const questions: any[] = []
  for (const qid of questionIds) {
    const q: any = await payload.findByID({ collection: 'questions', id: qid, depth: 1, overrideAccess: true }).catch(() => null)
    if (q) questions.push(q)
  }
  const byId = new Map(questions.map((q) => [String(q.id), q]))
  const answers = parseSessionAnswers(session.answers)
  const answerByQuestion = new Map(answers.map((a) => [a.questionId, a]))

  const started = new Date(session.startedAt).getTime()
  const ended = session.completedAt ? new Date(session.completedAt).getTime() : Date.now()
  const seconds = Math.max(0, Math.round((ended - started) / 1000))
  const minutes = Math.floor(seconds / 60)
  const score = session.score ?? answers.reduce((n, a) => n + a.marksAwarded, 0)
  const maxScore = session.maxScore ?? answers.reduce((n, a) => n + a.maxMarks, 0)

  // Accuracy per topic.
  const perTopic = new Map<string, { name: string; correct: number; total: number; marks: number; maxMarks: number }>()
  for (const q of questions) {
    const topicId = idOf(q.topic) ?? 'unknown'
    const name = typeof q.topic === 'object' ? (q.topic?.name ?? 'Topic') : 'Topic'
    const entry = perTopic.get(topicId) ?? { name, correct: 0, total: 0, marks: 0, maxMarks: 0 }
    const ans = answerByQuestion.get(String(q.id))
    entry.total += 1
    if (ans?.isCorrect) entry.correct += 1
    entry.marks += ans?.marksAwarded ?? 0
    entry.maxMarks += ans?.maxMarks ?? 0
    perTopic.set(topicId, entry)
  }

  // Mastery change per topic from the session snapshots.
  const before = (session.masteryBefore ?? {}) as Record<string, { mastery: number | null; attemptCount: number; label: string }>
  const after = (session.masteryAfter ?? {}) as Record<string, { mastery: number | null; attemptCount: number; label: string }>
  const masteryRows = [...perTopic.keys()].map((topicId) => ({
    topicId,
    name: perTopic.get(topicId)?.name ?? 'Topic',
    before: before[topicId] ?? null,
    after: after[topicId] ?? null,
  }))

  const wrong = questions.filter((q) => {
    const ans = answerByQuestion.get(String(q.id))
    return ans && !ans.isCorrect
  })

  // Weakest topic in this session (lowest after-mastery, else lowest accuracy).
  const weakest = [...perTopic.entries()]
    .map(([topicId, v]) => ({ topicId, ...v, mastery: after[topicId]?.mastery ?? null }))
    .sort((a, b) => {
      const ma = a.mastery ?? -1
      const mb = b.mastery ?? -1
      if (ma !== mb) return ma - mb
      return a.correct / Math.max(1, a.total) - b.correct / Math.max(1, b.total)
    })[0]

  const subjectId = idOf(session.subject) ?? ''

  return (
    <div className="max-w-2xl">
      <h1 className="text-2xl font-bold">Session summary</h1>
      <p className="mt-1 text-sm text-slate-600">
        {typeof session.subject === 'object' ? session.subject?.name : ''} · {session.mode} · started {formatDateTime(session.startedAt)}
        {session.completedAt ? ` · finished ${formatDateTime(session.completedAt)}` : ''}
      </p>

      <div className="mt-6 grid gap-3 sm:grid-cols-3">
        <div className="rounded-lg bg-white p-4 ring-1 ring-slate-200">
          <p className="text-2xl font-bold">
            {score} / {maxScore}
          </p>
          <p className="text-sm text-slate-500">Score (marks)</p>
        </div>
        <div className="rounded-lg bg-white p-4 ring-1 ring-slate-200">
          <p className="text-2xl font-bold">
            {minutes > 0 ? `${minutes}m ${seconds % 60}s` : `${seconds}s`}
          </p>
          <p className="text-sm text-slate-500">Time taken</p>
        </div>
        <div className="rounded-lg bg-white p-4 ring-1 ring-slate-200">
          <p className="text-2xl font-bold">
            {answers.length === 0 ? '—' : `${Math.round((answers.filter((a) => a.isCorrect).length / answers.length) * 100)}%`}
          </p>
          <p className="text-sm text-slate-500">Questions fully correct</p>
        </div>
      </div>

      <section className="mt-8">
        <h2 className="text-lg font-semibold">Accuracy per topic</h2>
        <ul className="mt-3 space-y-2">
          {[...perTopic.values()].map((t) => (
            <li key={t.name} className="rounded-lg bg-white px-4 py-3 ring-1 ring-slate-200">
              <span className="font-medium">{t.name}</span> · {t.correct} of {t.total} correct · {t.marks} / {t.maxMarks} marks
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-8">
        <h2 className="text-lg font-semibold">Mastery change</h2>
        {masteryRows.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">No mastery data yet.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {masteryRows.map((row) => (
              <li key={row.topicId} className="rounded-lg bg-white px-4 py-3 ring-1 ring-slate-200 text-sm">
                <span className="font-medium">{row.name}</span>:{' '}
                {row.before?.mastery === null || row.before === null
                  ? 'no data'
                  : `${Math.round((row.before.mastery ?? 0) * 100)}% (${row.before.label})`}{' '}
                →{' '}
                {row.after?.mastery === null || row.after === null
                  ? 'no data'
                  : `${Math.round((row.after.mastery ?? 0) * 100)}% (${row.after.label})`}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-8">
        <h2 className="text-lg font-semibold">Questions to review</h2>
        {wrong.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">No wrong questions — well done.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {wrong.map((q) => (
              <li key={String(q.id)} className="rounded-lg bg-white px-4 py-3 ring-1 ring-slate-200">
                <MathText text={q.text} />
                <p className="mt-2 text-sm">
                  <Link href={`/app/mistakes#${String(q.id)}`} className="text-indigo-600 underline">
                    See the worked solution in your mistake log
                  </Link>{' '}
                  ·{' '}
                  <Link href={`/app/practice/${String(q.id)}`} className="text-indigo-600 underline">
                    Try it again
                  </Link>
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="mt-8 flex flex-wrap gap-3">
        {weakest && subjectId && (
          <StartSessionButton subjectId={subjectId} topicIds={[weakest.topicId]} length={10} label={`Practise weakest topic: ${weakest.name}`} />
        )}
        <Link href="/app" className="inline-block min-h-[44px] rounded-md bg-white px-4 py-2 ring-1 ring-slate-300">
          Back to dashboard
        </Link>
      </div>
    </div>
  )
}
