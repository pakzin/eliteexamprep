import Link from 'next/link'
import { BookOpen, CheckCircle2 } from 'lucide-react'
import { kindLabels } from '@/lib/learning-content'
import { bestAttempt, newestAttempts, scorePercent } from '@/lib/learning-content'
import { getSessionUser } from '@/lib/auth'
import { getPayloadClient } from '@/lib/payload'
import { loadStudyResources } from '@/lib/study'
import { idOf } from '@/lib/access-rules'
import { PageHeader } from '@/components/app/PageHeader'
import { EmptyState } from '@/components/app/States'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'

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

  const selectClass =
    'border-input bg-background flex h-11 rounded-md border px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'

  return (
    <div>
      <PageHeader
        title="Study library"
        description="Lectures, notes, quizzes and past papers published by the Elite Exam Prep team, for the exams your organization has access to. Quizzes are marked on the server and their answers are only revealed after you submit."
        breadcrumbs={[
          { label: 'Today', href: '/app' },
          { label: 'Study library' },
        ]}
      />

      <form method="get" className="flex flex-wrap items-end gap-3">
        <div className="grid gap-1.5">
          <Label htmlFor="study-kind">Type</Label>
          <select id="study-kind" name="kind" defaultValue={params.kind ?? ''} className={selectClass}>
            <option value="">All types</option>
            <option value="lecture">Lecture</option>
            <option value="notes">Notes</option>
            <option value="quiz">Quiz</option>
            <option value="paper">Past paper</option>
          </select>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="study-subject">Subject</Label>
          <select id="study-subject" name="subject" defaultValue={params.subject ?? ''} className={selectClass}>
            <option value="">All subjects</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
        <Button type="submit">Filter</Button>
        <Link href="/app/study" className={cn('inline-flex min-h-11 items-center rounded-md border px-4 py-2 text-sm font-medium hover:bg-accent')}>
          Clear
        </Link>
      </form>

      <p className="text-muted-foreground mt-4 text-sm tnum">
        {resources.length} item{resources.length === 1 ? '' : 's'}
      </p>

      {resources.length === 0 ? (
        <div className="mt-3">
          <EmptyState
            icon={BookOpen}
            title="Nothing published yet for these filters"
            description="Your organization has no active exam access right now, or no study content has been published for it yet."
            actionLabel="Clear filters"
            actionHref="/app/study"
          />
        </div>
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
              <li key={r.id}>
                <Card>
                  <CardContent>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <Link href={`/app/study/${r.id}`} className="min-w-0 break-words font-medium hover:underline">
                        {r.title}
                      </Link>
                      <Badge variant="secondary">{kindLabels[r.kind as keyof typeof kindLabels] ?? r.kind}</Badge>
                    </div>
                    <p className="text-muted-foreground mt-1 flex flex-wrap items-center gap-2 text-xs">
                      <span>
                        {r.subject?.name ?? ''}
                        {r.lecture ? ` · ${r.lecture.title}` : ''}
                        {r.year ? ` · ${r.year}` : ''}
                        {questionCount ? ` · ${questionCount} question${questionCount === 1 ? '' : 's'}` : ''}
                      </span>
                      {done && (r.kind === 'lecture' || r.kind === 'notes') && (
                        <Badge variant="success" className="gap-1">
                          <CheckCircle2 className="size-3" aria-hidden="true" /> Completed
                        </Badge>
                      )}
                    </p>
                    {r.kind === 'quiz' && mine.length > 0 && (
                      <p className="text-muted-foreground mt-1 text-xs tnum">
                        Latest {latest ? `${scorePercent(latest)}%` : '—'} · Best {best ? `${scorePercent(best)}%` : '—'} · {mine.length} attempt
                        {mine.length === 1 ? '' : 's'}
                      </p>
                    )}
                    {r.kind === 'quiz' && mine.length === 0 && (
                      <p className="text-muted-foreground mt-1 text-xs">Not attempted yet</p>
                    )}
                    <Link
                      href={`/app/study/${r.id}`}
                      className="mt-2 inline-block text-sm text-indigo-600 underline dark:text-indigo-400"
                    >
                      {r.kind === 'quiz' ? 'Start quiz' : 'Open'}
                    </Link>
                  </CardContent>
                </Card>
              </li>
            )
          })}
        </ul>
      )}
      <p className="text-muted-foreground mt-6 text-xs">
        AI study help and file extraction are not part of this preview: they arrive with the hosted backend.
      </p>
    </div>
  )
}
