import Link from 'next/link'
import { kindLabels } from '@/lib/learning-content'
import { bestAttempt, newestAttempts, scorePercent } from '@/lib/learning-content'
import { getSessionUser } from '@/lib/auth'
import { getPayloadClient } from '@/lib/payload'
import { loadStudyResources } from '@/lib/study'
import { idOf } from '@/lib/access-rules'

export const dynamic = 'force-dynamic'

export default async function StudyLibraryPage({
  searchParams,
}: {
  searchParams: Promise<{ kind?: string; subject?: string }>
}) {
  const params = await searchParams
  const user = await getSessionUser()
  if (!user || !user.organizationId) return null
  const payload = await getPayloadClient()

  const { resources, subjects } = await loadStudyResources(payload, user, {
    kind: params.kind as 'lecture' | 'notes' | 'quiz' | 'paper' | undefined,
    subject: params.subject,
  })
  const completions: any[] = (
    await payload.find({ collection: 'completions', where: { user: { equals: user.id } }, limit: 500, depth: 0, overrideAccess: true })
  ).docs
  const completedIds = new Set(completions.map((c) => idOf(c.content)))
  const attempts: any[] = (
    await payload.find({ collection: 'quizAttempts', where: { user: { equals: user.id } }, limit: 200, depth: 0, overrideAccess: true })
  ).docs
  const attemptsByContent = new Map<string, { score: number; total: number; at: string }[]>()
  for (const a of attempts) {
    const key = idOf(a.content) ?? ''
    const list = attemptsByContent.get(key) ?? []
    list.push({ score: a.score, total: a.total, at: a.attemptedAt })
    attemptsByContent.set(key, list)
  }

  return (
    <div>
      <h1 className="text-2xl font-bold">Study library</h1>
      <p className="mt-1 text-sm text-slate-600">
        Lectures, notes, quizzes and past papers published by the Elite Exam Prep team, for the exams your
        organization has access to. Quizzes are marked on the server and their answers are only revealed after
        you submit.
      </p>

      <form method="get" className="mt-6 flex flex-wrap gap-3">
        <label className="text-sm">
          Type{' '}
          <select name="kind" defaultValue={params.kind ?? ''} className="rounded-md bg-white px-2 py-1.5 ring-1 ring-slate-300">
            <option value="">All types</option>
            <option value="lecture">Lecture</option>
            <option value="notes">Notes</option>
            <option value="quiz">Quiz</option>
            <option value="paper">Past paper</option>
          </select>
        </label>
        <label className="text-sm">
          Subject{' '}
          <select name="subject" defaultValue={params.subject ?? ''} className="rounded-md bg-white px-2 py-1.5 ring-1 ring-slate-300">
            <option value="">All subjects</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        </label>
        <button type="submit" className="rounded-md bg-indigo-600 px-3 py-1.5 text-sm text-white">Filter</button>
        <Link href="/app/study" className="rounded-md bg-white px-3 py-1.5 text-sm ring-1 ring-slate-300">Clear</Link>
      </form>

      <p className="mt-4 text-sm text-slate-500">
        {resources.length} item{resources.length === 1 ? '' : 's'}
      </p>

      {resources.length === 0 ? (
        <p className="mt-4 text-sm text-slate-500">
          Nothing published yet for these filters. Your organization has no active exam access right now, or no
          study content has been published for it yet.
        </p>
      ) : (
        <ul className="mt-3 space-y-3">
          {resources.map((r) => {
            const content = r.content as any
            const questionCount = Array.isArray(content?.questions) ? content.questions.length : 0
            const done = completedIds.has(r.id)
            const mine = attemptsByContent.get(r.id) ?? []
            const latest = newestAttempts(mine)[0]
            const best = bestAttempt(mine)
            return (
              <li key={r.id} className="rounded-lg bg-white p-4 ring-1 ring-slate-200">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <Link href={`/app/study/${r.id}`} className="min-w-0 break-words hover:underline">
                    <span className="font-medium">{r.title}</span>
                  </Link>
                  <span className="shrink-0 rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700">
                    {kindLabels[r.kind as keyof typeof kindLabels] ?? r.kind}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  {r.subject?.name ?? ''}
                  {r.lecture ? ` · ${r.lecture.title}` : ''}
                  {r.year ? ` · ${r.year}` : ''}
                  {questionCount ? ` · ${questionCount} question${questionCount === 1 ? '' : 's'}` : ''}
                  {done && (r.kind === 'lecture' || r.kind === 'notes') ? ' · ✓ Completed' : ''}
                </p>
                {r.kind === 'quiz' && mine.length > 0 && (
                  <p className="mt-1 text-xs text-slate-500">
                    Latest {latest ? `${scorePercent(latest)}%` : '—'} · Best {best ? `${scorePercent(best)}%` : '—'} · {mine.length} attempt{mine.length === 1 ? '' : 's'}
                  </p>
                )}
                {r.kind === 'quiz' && mine.length === 0 && (
                  <p className="mt-1 text-xs text-slate-500">Not attempted yet</p>
                )}
                <Link href={`/app/study/${r.id}`} className="mt-2 inline-block text-sm text-indigo-600 underline">
                  {r.kind === 'quiz' ? 'Start quiz' : 'Open'}
                </Link>
              </li>
            )
          })}
        </ul>
      )}
      <p className="mt-6 text-xs text-slate-400">
        AI study help and file extraction are not part of this preview: they arrive with the hosted backend.
      </p>
    </div>
  )
}
