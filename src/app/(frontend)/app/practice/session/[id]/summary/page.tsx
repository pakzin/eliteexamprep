import Link from 'next/link'
import { ArrowRight, CheckCircle2, ListChecks } from 'lucide-react'
import { notFound } from 'next/navigation'
import { getSessionUser } from '@/lib/auth'
import { getPayloadClient } from '@/lib/payload'
import { idOf } from '@/lib/access-rules'
import { formatDateTime } from '@/lib/format-date'
import { parseSessionAnswers } from '@/lib/sessions'
import { MathText } from '@/components/MathText'
import { StartSessionButton } from '@/components/StartSessionButton'
import { PageHeader } from '@/components/app/PageHeader'
import { ScoreRing } from '@/components/app/ScoreRing'
import { EmptyState } from '@/components/app/States'
import { MasteryBadge } from '@/components/MasteryBadge'
import { Badge } from '@/components/ui/badge'
import { buttonVariants } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import type { MasteryLabel } from '@/lib/mastery'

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
  const answers = parseSessionAnswers(session.answers)
  const answerByQuestion = new Map(answers.map((a) => [a.questionId, a]))

  const started = new Date(session.startedAt).getTime()
  const ended = session.completedAt ? new Date(session.completedAt).getTime() : Date.now()
  const seconds = Math.max(0, Math.round((ended - started) / 1000))
  const minutes = Math.floor(seconds / 60)
  const score = session.score ?? answers.reduce((n, a) => n + a.marksAwarded, 0)
  const maxScore = session.maxScore ?? answers.reduce((n, a) => n + a.maxMarks, 0)
  const percent = maxScore > 0 ? Math.round((score / maxScore) * 100) : 0
  const fullyCorrect = answers.filter((a) => a.isCorrect).length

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
      <PageHeader
        title="Session summary"
        description={`${typeof session.subject === 'object' ? session.subject?.name : ''} · ${session.mode} · started ${formatDateTime(session.startedAt)}${session.completedAt ? ` · finished ${formatDateTime(session.completedAt)}` : ''}`}
        breadcrumbs={[
          { label: 'Today', href: '/app' },
          { label: 'Session summary' },
        ]}
      />

      {/* Score ring with a reduced-motion-safe entrance: the pop
          animation only runs when the user has not asked for reduced
          motion (motion-safe variant). */}
      <Card>
        <CardContent className="flex flex-col items-center gap-4 py-6 sm:flex-row sm:justify-around">
          <div className="motion-safe:animate-in motion-safe:zoom-in-95 motion-safe:duration-300">
            <ScoreRing percentage={percent} label="Marks scored" />
          </div>
          <div className="grid w-full max-w-xs grid-cols-3 gap-3 text-center sm:w-auto sm:flex-1">
            <div>
              <p className="text-2xl font-bold tnum">
                {score} / {maxScore}
              </p>
              <p className="text-muted-foreground text-xs">Score (marks)</p>
            </div>
            <div>
              <p className="text-2xl font-bold tnum">{minutes > 0 ? `${minutes}m ${seconds % 60}s` : `${seconds}s`}</p>
              <p className="text-muted-foreground text-xs">Time taken</p>
            </div>
            <div>
              <p className="text-2xl font-bold tnum">
                {fullyCorrect} / {answers.length}
              </p>
              <p className="text-muted-foreground text-xs">Fully correct</p>
            </div>
          </div>
        </CardContent>
      </Card>
      {percent >= 75 && (
        <p className="mt-3 flex items-center gap-2 text-sm font-medium text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="size-4" aria-hidden="true" /> Great session — 75% or more of the marks.
        </p>
      )}

      <section className="mt-8" aria-label="Accuracy per topic">
        <h2 className="text-lg font-semibold">Accuracy per topic</h2>
        <ul className="mt-3 space-y-2">
          {[...perTopic.values()].map((t) => (
            <li key={t.name}>
              <Card>
                <CardContent className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">{t.name}</span>
                  <span className="text-muted-foreground text-sm tnum">
                    {t.correct} of {t.total} correct · {t.marks} / {t.maxMarks} marks
                  </span>
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-8" aria-label="Mastery change">
        <h2 className="text-lg font-semibold">Mastery change</h2>
        {masteryRows.length === 0 ? (
          <div className="mt-3">
            <EmptyState icon={ListChecks} title="No mastery data yet" description="Mastery appears after your first few attempts on a topic." />
          </div>
        ) : (
          <ul className="mt-3 space-y-2">
            {masteryRows.map((row) => (
              <li key={row.topicId}>
                <Card>
                  <CardContent className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-medium">{row.name}</span>
                    {row.before?.mastery === null || row.before === null ? (
                      <span className="text-muted-foreground">no data</span>
                    ) : (
                      <>
                        <span className="tnum">{Math.round((row.before.mastery ?? 0) * 100)}%</span>
                        <MasteryBadge label={(row.before.label ?? 'Insufficient data') as MasteryLabel} />
                      </>
                    )}
                    <ArrowRight className="text-muted-foreground size-4" aria-hidden="true" />
                    {row.after?.mastery === null || row.after === null ? (
                      <span className="text-muted-foreground">no data</span>
                    ) : (
                      <>
                        <span className="tnum">{Math.round((row.after.mastery ?? 0) * 100)}%</span>
                        <MasteryBadge label={(row.after.label ?? 'Insufficient data') as MasteryLabel} />
                      </>
                    )}
                  </CardContent>
                </Card>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-8" aria-label="Questions to review">
        <h2 className="text-lg font-semibold">Questions to review</h2>
        {wrong.length === 0 ? (
          <div className="mt-3">
            <EmptyState
              icon={CheckCircle2}
              title="No wrong questions"
              description="Every question in this session was fully correct. Well done."
            />
          </div>
        ) : (
          <ul className="mt-3 space-y-2">
            {wrong.map((q) => (
              <li key={String(q.id)}>
                <Card>
                  <CardContent>
                    <MathText text={q.text} />
                    <p className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                      <Badge variant="destructive">Needs review</Badge>
                      <Link href={`/app/mistakes#${String(q.id)}`} className="text-indigo-600 underline dark:text-indigo-400">
                        See the worked solution in your mistake log
                      </Link>
                      <Link href={`/app/practice/${String(q.id)}`} className="text-indigo-600 underline dark:text-indigo-400">
                        Try it again
                      </Link>
                    </p>
                  </CardContent>
                </Card>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="mt-8 flex flex-wrap gap-3">
        {weakest && subjectId && (
          <StartSessionButton subjectId={subjectId} topicIds={[weakest.topicId]} length={10} label={`Practise weakest topic: ${weakest.name}`} />
        )}
        <Link href="/app" className={cn(buttonVariants({ variant: 'outline' }), 'min-h-11')}>
          Back to Today
        </Link>
      </div>
    </div>
  )
}
