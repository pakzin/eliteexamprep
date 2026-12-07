import Link from 'next/link'
import { getSessionUser } from '@/lib/auth'
import { getPayloadClient } from '@/lib/payload'
import { idOf } from '@/lib/access-rules'
import { computeMistakes } from '@/lib/mistakes'
import { formatDateTime } from '@/lib/format-date'
import { MathBlock, MathText } from '@/components/MathText'

export const dynamic = 'force-dynamic'

export default async function MistakesPage({
  searchParams,
}: {
  searchParams: Promise<{ subject?: string; topic?: string; resolved?: string }>
}) {
  const params = await searchParams
  const user = await getSessionUser()
  if (!user || !user.organizationId) return null
  const payload = await getPayloadClient()

  const attempts: any[] = (
    await payload.find({
      collection: 'attempts',
      where: { user: { equals: user.id } },
      sort: '-attemptedAt',
      limit: 1000,
      depth: 1,
      overrideAccess: true,
    })
  ).docs
  const entries = computeMistakes(
    attempts.map((a) => ({
      questionId: idOf(a.question) ?? '',
      isCorrect: Boolean(a.isCorrect),
      attemptedAt: a.attemptedAt,
      response: a.response,
    })),
  )
  const questions = new Map<string, any>()
  for (const e of entries) {
    const q: any = await payload.findByID({ collection: 'questions', id: e.questionId, depth: 2, overrideAccess: true }).catch(() => null)
    if (q) questions.set(e.questionId, q)
  }

  const subjects: any[] = (
    await payload.find({ collection: 'subjects', limit: 100, depth: 0, overrideAccess: true })
  ).docs
  const topics: any[] = (
    await payload.find({ collection: 'topics', limit: 500, depth: 0, overrideAccess: true })
  ).docs

  const showResolved = params.resolved === 'true'
  const items = entries
    .filter((e) => {
      const q = questions.get(e.questionId)
      if (!q) return false
      if (params.subject && idOf(q.subject) !== params.subject) return false
      if (params.topic && idOf(q.topic) !== params.topic) return false
      if (e.resolved && !showResolved) return false
      return true
    })
    .map((e) => ({ entry: e, question: questions.get(e.questionId) }))

  return (
    <div>
      <h1 className="text-2xl font-bold">Mistake log</h1>
      <p className="mt-1 text-sm text-slate-600">
        Every question you got wrong, latest first. An item is marked resolved once you have answered it correctly
        twice since the last wrong attempt.
      </p>

      <form method="get" className="mt-4 flex flex-wrap gap-3">
        <label className="text-sm">
          Subject{' '}
          <select name="subject" defaultValue={params.subject ?? ''} className="rounded-md bg-white px-2 py-1.5 ring-1 ring-slate-300">
            <option value="">All subjects</option>
            {subjects.map((s) => (
              <option key={String(s.id)} value={String(s.id)}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          Topic{' '}
          <select name="topic" defaultValue={params.topic ?? ''} className="rounded-md bg-white px-2 py-1.5 ring-1 ring-slate-300">
            <option value="">All topics</option>
            {topics.map((t) => (
              <option key={String(t.id)} value={String(t.id)}>
                {t.name}
                {typeof t.subject === 'object' && t.subject?.name ? ` — ${t.subject.name}` : ''}
              </option>
            ))}
          </select>
        </label>
        <label className="flex min-h-[44px] items-center gap-2 text-sm">
          <input type="checkbox" name="resolved" value="true" defaultChecked={showResolved} /> Show resolved
        </label>
        <button type="submit" className="min-h-[44px] rounded-md bg-indigo-600 px-3 py-1.5 text-sm text-white">
          Filter
        </button>
        <Link href="/app/mistakes" className="rounded-md bg-white px-3 py-1.5 text-sm ring-1 ring-slate-300">
          Clear
        </Link>
      </form>

      {items.length === 0 ? (
        <p className="mt-4 text-sm text-slate-500">No mistakes match these filters. Nice work.</p>
      ) : (
        <ul className="mt-4 space-y-3">
          {items.map(({ entry, question }) => (
            <li key={entry.questionId} id={entry.questionId} className="rounded-lg bg-white p-4 ring-1 ring-slate-200">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm text-slate-500">
                  {typeof question.topic === 'object' ? question.topic?.name : ''} · {formatDateTime(entry.latestWrongAt)}
                </span>
                <span className={`rounded-full px-2 py-0.5 text-xs ring-1 ${entry.resolved ? 'bg-emerald-50 text-emerald-700 ring-emerald-200' : 'bg-red-50 text-red-700 ring-red-200'}`}>
                  {entry.resolved ? 'Resolved' : 'Open'}
                </span>
              </div>
              <MathBlock text={question.text} className="mt-2 leading-relaxed" />
              <p className="mt-2 text-sm">
                Your answer: <MathText text={entry.latestWrongResponse || '(no answer)'} />
              </p>
              <p className="mt-1 text-sm">
                Correct answer: <MathText text={String(question.correctAnswer)} />
              </p>
              {question.workedSolution && (
                <div className="mt-2">
                  <p className="text-sm font-medium">Worked solution</p>
                  <MathBlock text={question.workedSolution} className="mt-1 text-sm leading-relaxed" />
                </div>
              )}
              {Array.isArray(question.parts) && question.parts.length > 0 && (
                <ul className="mt-2 space-y-1 text-sm">
                  {question.parts.map((p: any) => (
                    <li key={p.label}>
                      Part ({p.label}): correct answer <MathText text={String(p.correctAnswer)} />
                      {p.workedSolution ? (
                        <>
                          {' — '}
                          <MathText text={p.workedSolution} />
                        </>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-2 text-sm text-slate-500">
                Correct {entry.correctAfterWrong} of 2 times since this mistake · {entry.totalAttempts} attempt{entry.totalAttempts === 1 ? '' : 's'} in total
              </p>
              <Link
                href={`/app/practice/${entry.questionId}`}
                className="mt-3 inline-block min-h-[44px] rounded-md bg-indigo-600 px-3 py-2 text-sm text-white"
              >
                Try again
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
