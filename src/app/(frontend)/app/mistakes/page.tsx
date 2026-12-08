import Link from 'next/link'
import { CheckCircle2 } from 'lucide-react'
import { getSessionUser } from '@/lib/auth'
import { getPayloadClient } from '@/lib/payload'
import { idOf } from '@/lib/access-rules'
import { computeMistakes } from '@/lib/mistakes'
import { formatDateTime } from '@/lib/format-date'
import { MathBlock, MathText } from '@/components/MathText'
import { PageHeader } from '@/components/app/PageHeader'
import { EmptyState } from '@/components/app/States'
import { Badge } from '@/components/ui/badge'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'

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

  const selectClass =
    'border-input bg-background flex h-11 rounded-md border px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'

  return (
    <div>
      <PageHeader
        title="Mistake log"
        description="Every question you got wrong, latest first. An item is marked resolved once you have answered it correctly twice since the last wrong attempt."
        breadcrumbs={[
          { label: 'Today', href: '/app' },
          { label: 'Mistake log' },
        ]}
      />

      <form method="get" className="flex flex-wrap items-end gap-3">
        <div className="grid gap-1.5">
          <Label htmlFor="mistakes-subject">Subject</Label>
          <select id="mistakes-subject" name="subject" defaultValue={params.subject ?? ''} className={selectClass}>
            <option value="">All subjects</option>
            {subjects.map((s) => (
              <option key={String(s.id)} value={String(s.id)}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="mistakes-topic">Topic</Label>
          <select id="mistakes-topic" name="topic" defaultValue={params.topic ?? ''} className={selectClass}>
            <option value="">All topics</option>
            {topics.map((t) => (
              <option key={String(t.id)} value={String(t.id)}>
                {t.name}
                {typeof t.subject === 'object' && t.subject?.name ? ` — ${t.subject.name}` : ''}
              </option>
            ))}
          </select>
        </div>
        <Label htmlFor="mistakes-resolved" className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
          <Checkbox id="mistakes-resolved" name="resolved" value="true" defaultChecked={showResolved} />
          Show resolved
        </Label>
        <Button type="submit">Filter</Button>
        <Link href="/app/mistakes" className={cn(buttonVariants({ variant: 'outline' }), 'min-h-11')}>
          Clear
        </Link>
      </form>

      {items.length === 0 ? (
        <div className="mt-6">
          <EmptyState
            icon={CheckCircle2}
            title="No mistakes match these filters"
            description="Nice work — either nothing is wrong yet, or the filters hide it. Try clearing the filters."
            actionLabel="Clear filters"
            actionHref="/app/mistakes"
          />
        </div>
      ) : (
        <ul className="mt-6 space-y-3">
          {items.map(({ entry, question }) => (
            <li key={entry.questionId} id={entry.questionId}>
              <Card>
                <CardContent>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-muted-foreground text-sm">
                      {typeof question.topic === 'object' ? question.topic?.name : ''} · {formatDateTime(entry.latestWrongAt)}
                    </span>
                    <Badge variant={entry.resolved ? 'success' : 'destructive'}>
                      {entry.resolved ? 'Resolved' : 'Open'}
                    </Badge>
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
                  <p className="text-muted-foreground mt-2 text-sm tnum">
                    Correct {entry.correctAfterWrong} of 2 times since this mistake · {entry.totalAttempts} attempt
                    {entry.totalAttempts === 1 ? '' : 's'} in total
                  </p>
                  <Link
                    href={`/app/practice/${entry.questionId}`}
                    className={cn(buttonVariants(), 'mt-3 min-h-11')}
                  >
                    Try again
                  </Link>
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
