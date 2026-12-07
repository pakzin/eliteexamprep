import Link from 'next/link'
import { getSessionUser } from '@/lib/auth'
import { bestAttempt } from '@/lib/learning-content'
import { formatDate, formatDateTime } from '@/lib/format-date'
import { getPayloadClient } from '@/lib/payload'
import { idOf } from '@/lib/access-rules'
import { recommendNextTopic } from '@/lib/session-builder'
import { assignmentStatusForStudent } from '@/lib/assignments'
import { dueReviewCount } from '@/lib/sessions'
import { MasteryBadge } from '@/components/MasteryBadge'
import { MathText } from '@/components/MathText'
import { StartSessionButton } from '@/components/StartSessionButton'
import type { MasteryLabel } from '@/lib/mastery'

export const dynamic = 'force-dynamic'


export default async function StudentDashboard() {
  const user = await getSessionUser()
  if (!user) return null
  const payload = await getPayloadClient()

  const daysUntilExam = user.examDate
    ? Math.max(0, Math.ceil((new Date(user.examDate).getTime() - Date.now()) / (24 * 60 * 60 * 1000)))
    : null

  const attempts: any[] = (
    await payload.find({
      collection: 'attempts',
      where: { user: { equals: user.id } },
      sort: '-attemptedAt',
      limit: 8,
      depth: 1,
      overrideAccess: true,
    })
  ).docs

  const performance: any[] = (
    await payload.find({
      collection: 'topicPerformance',
      where: { user: { equals: user.id } },
      limit: 50,
      depth: 1,
      overrideAccess: true,
    })
  ).docs

  const studyCompletions: any[] = (
    await payload.find({
      collection: 'completions',
      where: { user: { equals: user.id } },
      limit: 500,
      depth: 0,
      overrideAccess: true,
    })
  ).docs
  const quizAttempts: any[] = (
    await payload.find({
      collection: 'quizAttempts',
      where: { user: { equals: user.id } },
      sort: '-attemptedAt',
      limit: 50,
      depth: 0,
      overrideAccess: true,
    })
  ).docs
  const bestQuiz = bestAttempt(quizAttempts.map((a) => ({ ...a, at: a.attemptedAt })))

  // "What to practise next": lowest mastery, or the topic with too
  // little data. Topics come from topicPerformance rows (depth 1),
  // which carry the topic name and its subject.
  const topicNames: Record<string, string> = {}
  const topicSubjects: Record<string, string> = {}
  for (const p of performance) {
    const topicId = idOf(p.topic) ?? ''
    if (!topicId) continue
    topicNames[topicId] = typeof p.topic === 'object' ? (p.topic?.name ?? 'Topic') : 'Topic'
    topicSubjects[topicId] = idOf(p.topic?.subject) ?? ''
  }
  const recommendation = recommendNextTopic(
    performance.map((p) => ({
      topicId: idOf(p.topic) ?? '',
      mastery: p.mastery ?? null,
      attemptCount: p.attemptCount ?? 0,
    })),
    topicNames,
  )
  const dueReviews = await dueReviewCount(payload, user.id)
  const activeSessions: any[] = (
    await payload.find({
      collection: 'practiceSessions',
      where: { and: [{ student: { equals: user.id } }, { status: { equals: 'active' } }] },
      sort: '-startedAt',
      limit: 3,
      depth: 1,
      overrideAccess: true,
    })
  ).docs

  return (
    <div>
      <h1 className="text-2xl font-bold">Welcome back, {user.name.split(' ')[0] ?? user.name}</h1>
      <p className="mt-1 text-slate-600">
        {user.organization?.name}
        {daysUntilExam !== null && <> · <strong>{daysUntilExam} days</strong> until your exam{user.examDate ? ` (${formatDate(user.examDate)})` : ''}</>}
        {daysUntilExam === null && <> · set your exam date in your <Link href="/app/profile" className="text-indigo-600 underline">profile</Link> to see a countdown.</>}
      </p>

      {(recommendation || dueReviews > 0 || activeSessions.length > 0) && (
        <section className="mt-6 space-y-3" aria-label="What to practise next">
          {recommendation && topicSubjects[recommendation.topicId] && (
            <div className="rounded-lg bg-indigo-50 p-4 ring-1 ring-indigo-200">
              <h2 className="font-semibold">What to practise next</h2>
              <p className="mt-1 text-sm text-slate-700">{recommendation.reason}</p>
              <div className="mt-3">
                <StartSessionButton
                  subjectId={topicSubjects[recommendation.topicId]}
                  topicIds={[recommendation.topicId]}
                  length={10}
                  label="Start"
                />
              </div>
            </div>
          )}
          {dueReviews > 0 && (
            <div className="rounded-lg bg-white p-4 ring-1 ring-slate-200">
              <p className="font-medium">
                {dueReviews} question{dueReviews === 1 ? '' : 's'} due for review
              </p>
              <p className="mt-1 text-sm text-slate-500">Spaced review keeps what you got wrong fresh.</p>
              <Link href="/app/practice/new" className="mt-2 inline-block text-sm text-indigo-600 underline">
                Start a review session
              </Link>
            </div>
          )}
          {activeSessions.map((s: any) => (
            <div key={String(s.id)} className="rounded-lg bg-white p-4 ring-1 ring-slate-200">
              <p className="font-medium">
                Resume your {s.mode} session
                {typeof s.subject === 'object' && s.subject?.name ? ` · ${s.subject.name}` : ''}
              </p>
              <p className="mt-1 text-sm text-slate-500">
                Question {(s.currentIndex ?? 0) + 1} of {Array.isArray(s.questionIds) ? s.questionIds.length : '?'}
              </p>
              <Link href={`/app/practice/session/${String(s.id)}`} className="mt-2 inline-block text-sm text-indigo-600 underline">
                Resume session
              </Link>
            </div>
          ))}
        </section>
      )}

      {user.organizationId ? <AssignedToYou userId={user.id} organizationId={user.organizationId} /> : null}

      <section className="mt-8">
        <h2 className="text-lg font-semibold">Topic mastery</h2>
        {performance.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">No attempts yet. Practise a question from the library and your mastery will appear here.</p>
        ) : (
          <ul className="mt-3 grid gap-3 sm:grid-cols-2">
            {performance.map((p) => (
              <li key={String(p.id)} className="rounded-lg bg-white p-4 ring-1 ring-slate-200">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium">{typeof p.topic === 'object' ? p.topic?.name : 'Topic'}</span>
                  <MasteryBadge label={(p.label ?? 'Insufficient data') as MasteryLabel} />
                </div>
                <p className="mt-1 text-sm text-slate-500">
                  {p.attemptCount} attempt{p.attemptCount === 1 ? '' : 's'}
                  {(p.label ?? 'Insufficient data') === 'Insufficient data' ? (
                    <>
                      {' '}
                      · Answer {Math.max(0, 3 - (p.attemptCount ?? 0))} more to unlock mastery.{' '}
                      <Link href={`/app/practice/new?topic=${idOf(p.topic) ?? ''}`} className="text-indigo-600 underline">
                        Start now
                      </Link>
                    </>
                  ) : (
                    ` · ${Math.round((p.mastery ?? 0) * 100)}% recency-weighted accuracy`
                  )}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-8">
        <h2 className="text-lg font-semibold">Study progress</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <div className="rounded-lg bg-white p-4 ring-1 ring-slate-200">
            <p className="text-2xl font-bold">{studyCompletions.length}</p>
            <p className="text-sm text-slate-500">Lectures &amp; notes completed</p>
          </div>
          <div className="rounded-lg bg-white p-4 ring-1 ring-slate-200">
            <p className="text-2xl font-bold">{quizAttempts.length}</p>
            <p className="text-sm text-slate-500">Quiz attempts</p>
          </div>
          <div className="rounded-lg bg-white p-4 ring-1 ring-slate-200">
            <p className="text-2xl font-bold">
              {bestQuiz && bestQuiz.total ? `${Math.round((bestQuiz.score / bestQuiz.total) * 100)}%` : '—'}
            </p>
            <p className="text-sm text-slate-500">Best quiz score{bestQuiz ? ` · ${bestQuiz.title}` : ''}</p>
          </div>
        </div>
        <Link href="/app/study" className="mt-3 inline-block text-sm text-indigo-600 underline">
          Open the study library
        </Link>
      </section>

      <section className="mt-8">
        <h2 className="text-lg font-semibold">Recent attempts</h2>
        {attempts.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">Nothing yet.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {attempts.map((a) => (
              <li key={String(a.id)} className="rounded-lg bg-white px-4 py-3 ring-1 ring-slate-200">
                <Link href={`/app/practice/${a.question?.id ?? ''}`} className="hover:underline">
                  <MathText text={typeof a.question === 'object' ? (a.question?.text ?? '') : ''} />
                </Link>
                <p className="text-sm text-slate-500">
                  {a.isCorrect ? 'Correct' : 'Incorrect'} · {formatDateTime(a.attemptedAt)}
                </p>
              </li>
            ))}
          </ul>
        )}
        <Link href="/app/library" className="mt-4 inline-block rounded-md bg-indigo-600 px-4 py-2 text-white hover:bg-indigo-700">
          Practise questions
        </Link>
      </section>
    </div>
  )
}

async function AssignedToYou({ userId, organizationId }: { userId: string; organizationId: string }) {
  const payload = await getPayloadClient()
  const classes: any[] = (
    await payload.find({
      collection: 'classes',
      where: { and: [{ organization: { equals: organizationId } }, { students: { contains: userId } }] },
      limit: 20,
      depth: 0,
      overrideAccess: true,
    })
  ).docs
  if (classes.length === 0) return null
  const classIds = classes.map((c) => String(c.id))
  const assignments: any[] = (
    await payload.find({
      collection: 'assignments',
      where: { and: [{ class: { in: classIds } }, { status: { equals: 'active' } }] },
      sort: 'dueAt',
      limit: 20,
      depth: 1,
      overrideAccess: true,
    })
  ).docs
  if (assignments.length === 0) return null
  const sessions: any[] = (
    await payload.find({
      collection: 'practiceSessions',
      where: { student: { equals: userId } },
      limit: 200,
      depth: 0,
      overrideAccess: true,
    })
  ).docs
  const myQuizAttempts: any[] = (
    await payload.find({
      collection: 'quizAttempts',
      where: { user: { equals: userId } },
      limit: 200,
      depth: 0,
      overrideAccess: true,
      sort: '-attemptedAt',
    })
  ).docs
  const myCompletions: any[] = (
    await payload.find({
      collection: 'completions',
      where: { user: { equals: userId } },
      limit: 200,
      depth: 0,
      overrideAccess: true,
    })
  ).docs
  const topics: any[] = (
    await payload.find({ collection: 'topics', limit: 500, depth: 1, overrideAccess: true })
  ).docs
  const topicSubject = new Map(topics.map((t) => [String(t.id), idOf(t.subject) ?? '']))

  return (
    <section className="mt-8">
      <h2 className="text-lg font-semibold">Assigned to you</h2>
      <ul className="mt-3 space-y-2">
        {assignments.map((a: any) => {
          const quizId = idOf(a.quiz)
          const studyId = idOf(a.studyItem)
          const st = assignmentStatusForStudent({
            assignment: { type: a.type, dueAt: a.dueAt },
            sessions: sessions
              .filter((x) => idOf(x.assignment) === String(a.id))
              .map((x) => ({ status: x.status, completedAt: x.completedAt ?? null, score: x.score ?? 0, maxScore: x.maxScore ?? 0 })),
            quizAttempts: myQuizAttempts
              .filter((x) => quizId && idOf(x.content) === quizId)
              .map((x) => ({ attemptedAt: x.attemptedAt, score: x.score, total: x.total })),
            completions: myCompletions
              .filter((x) => studyId && idOf(x.content) === studyId)
              .map((x) => ({ completedAt: x.completedAt })),
          })
          const topicIds = (a.topics ?? []).map((t: unknown) => idOf(t)).filter(Boolean) as string[]
          const subjectId = topicIds.length > 0 ? (topicSubject.get(topicIds[0]) ?? '') : ''
          const existingSession = sessions.find((x) => idOf(x.assignment) === String(a.id) && x.status === 'active')
          return (
            <li key={String(a.id)} className="rounded-lg bg-white px-4 py-3 ring-1 ring-slate-200">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-medium">{a.title}</p>
                  <p className="text-sm text-slate-500">
                    Due {formatDate(a.dueAt)} · {st.status}
                    {st.scorePercent !== null ? ` · ${st.scorePercent}%` : ''}
                  </p>
                </div>
                {a.type === 'topicPractice' && subjectId && topicIds.length > 0 ? (
                  existingSession ? (
                    <Link href={`/app/practice/session/${String(existingSession.id)}`} className="rounded-md bg-indigo-600 px-3 py-2 text-sm text-white">
                      Continue
                    </Link>
                  ) : (
                    <StartSessionButton
                      subjectId={subjectId}
                      topicIds={topicIds}
                      length={a.questionCount ?? 10}
                      assignmentId={String(a.id)}
                      label="Start assignment"
                      className="rounded-md bg-indigo-600 px-3 py-2 text-sm text-white hover:bg-indigo-700"
                    />
                  )
                ) : quizId || studyId ? (
                  <Link href={`/app/study/${quizId ?? studyId}`} className="rounded-md bg-indigo-600 px-3 py-2 text-sm text-white">
                    Open study item
                  </Link>
                ) : null}
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
