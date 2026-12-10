import Link from 'next/link'
import { CheckCircle2, Library } from 'lucide-react'
import { BookmarkButton } from '@/components/BookmarkButton'
import { ImportanceBadge } from '@/components/ImportanceBadge'
import { MathText } from '@/components/MathText'
import { resolveImportanceDisplay } from '@/lib/question-importance'
import { getSessionUser } from '@/lib/auth'
import { getAccessibleTopicIds, getLiveGrants } from '@/lib/grants'
import { buildLibraryWhere } from '@/lib/library'
import { getPayloadClient } from '@/lib/payload'
import { idOf } from '@/lib/access-rules'
import { PageHeader } from '@/components/app/PageHeader'
import { EmptyState } from '@/components/app/States'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'

export const dynamic = 'force-dynamic'

export default async function LibraryPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; board?: string; topic?: string; year?: string; difficulty?: string; page?: string }>
}) {
  const params = await searchParams
  const user = await getSessionUser()
  if (!user || !user.organizationId) return null
  const payload = await getPayloadClient()
  const grants = await getLiveGrants(payload, user.organizationId)
  const topicIds = await getAccessibleTopicIds(payload, grants)

  const topics: any[] = topicIds.length
    ? (await payload.find({ collection: 'topics', where: { id: { in: topicIds } }, limit: 500, depth: 1, overrideAccess: true })).docs
    : []
  const boards: any[] = (await payload.find({ collection: 'boards', limit: 100, depth: 0, overrideAccess: true })).docs
  const bookmarked: any[] = (
    await payload.find({ collection: 'bookmarks', where: { user: { equals: user.id } }, limit: 500, depth: 0, overrideAccess: true })
  ).docs
  const bookmarkedIds = new Set(bookmarked.map((b) => idOf(b.question)))
  // Completed ticks: questions the student has answered correctly
  // at least once.
  const attempts: any[] = (
    await payload.find({
      collection: 'attempts',
      where: { and: [{ user: { equals: user.id } }, { isCorrect: { equals: true } }] },
      limit: 1000,
      depth: 0,
      overrideAccess: true,
    })
  ).docs
  const completedIds = new Set(attempts.map((a) => idOf(a.question)))

  const page = Math.max(1, Number(params.page ?? 1) || 1)
  const query = (params.q ?? '').trim()
  // Grant-scope guard (src/lib/library.ts, unit-tested): a topic
  // filter outside the grant scope must not replace the
  // grant-scoped clause. The topic dropdown only offers granted
  // topics, so this only bites hand-crafted URLs.
  const where = buildLibraryWhere(topicIds, params)
  if (!where) {
    return (
      <div>
        <PageHeader title="Resource library" description="Your organization has no active exam access right now. Ask your teacher or institute manager." />
        <EmptyState icon={Library} title="No exam access" description="Questions appear here once your organization has live exam access." />
      </div>
    )
  }

  const res: any = await payload.find({
    collection: 'questions',
    where: where as never,
    page,
    limit: 20,
    depth: 2,
    overrideAccess: true,
  })

  const pageLink = (p: number) => {
    const sp = new URLSearchParams()
    if (query) sp.set('q', query)
    if (params.board) sp.set('board', params.board)
    if (params.topic) sp.set('topic', params.topic)
    if (params.year) sp.set('year', params.year)
    if (params.difficulty) sp.set('difficulty', params.difficulty)
    sp.set('page', String(p))
    return `/app/library?${sp.toString()}`
  }
  const years = [...new Set(res.docs.map((d: any) => d.year).filter((y: unknown) => typeof y === 'number'))].sort((a, b) => Number(b) - Number(a))
  const selectClass =
    'border-input bg-background flex h-11 rounded-md border px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'

  return (
    <div>
      <PageHeader
        title="Resource library"
        description={`Only exams your organization has access to are shown${[...new Set(grants.map((g) => g.subjectName))].filter(Boolean).join(', ') ? `: ${[...new Set(grants.map((g) => g.subjectName))].join(', ')}` : ''}.`}
        breadcrumbs={[
          { label: 'Today', href: '/app' },
          { label: 'Resource library' },
        ]}
      />

      <form method="get" className="flex flex-wrap items-end gap-3">
        <div className="grid gap-1.5">
          <Label htmlFor="library-q">Search</Label>
          <Input id="library-q" name="q" defaultValue={query} placeholder="Search question text…" className="w-64" />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="library-board">Board</Label>
          <select id="library-board" name="board" defaultValue={params.board ?? ''} className={selectClass}>
            <option value="">All boards</option>
            {boards.map((b) => (
              <option key={String(b.id)} value={String(b.id)}>
                {b.name}
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="library-topic">Topic</Label>
          <select id="library-topic" name="topic" defaultValue={params.topic ?? ''} className={selectClass}>
            <option value="">All topics</option>
            {topics.map((t) => (
              <option key={String(t.id)} value={String(t.id)}>
                {t.name}
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="library-year">Year</Label>
          <select id="library-year" name="year" defaultValue={params.year ?? ''} className={selectClass}>
            <option value="">All years</option>
            {years.map((y) => (
              <option key={String(y)} value={String(y)}>
                {String(y)}
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="library-difficulty">Difficulty</Label>
          <select id="library-difficulty" name="difficulty" defaultValue={params.difficulty ?? ''} className={selectClass}>
            <option value="">All</option>
            <option value="easy">Easy</option>
            <option value="medium">Medium</option>
            <option value="hard">Hard</option>
          </select>
        </div>
        <Button type="submit">Filter</Button>
        <Link href="/app/library" className={cn('inline-flex min-h-11 items-center rounded-md border px-4 py-2 text-sm font-medium hover:bg-accent')}>
          Clear
        </Link>
      </form>

      <p className="text-muted-foreground mt-4 text-sm tnum">
        {res.totalDocs} question{res.totalDocs === 1 ? '' : 's'} · page {res.page} of {res.totalPages}
      </p>
      {res.docs.length === 0 ? (
        <div className="mt-3">
          <EmptyState
            icon={Library}
            title="No questions match"
            description="Try a different search or clear the filters to see everything your organization can access."
            actionLabel="Clear filters"
            actionHref="/app/library"
          />
        </div>
      ) : (
        <ul className="mt-3 space-y-3">
          {res.docs.map((q: any) => {
            const topicId = idOf(q.topic) ?? ''
            const completed = completedIds.has(String(q.id))
            return (
              <li key={String(q.id)}>
                <Card>
                  <CardContent>
                    <div className="flex items-start justify-between gap-3">
                      <Link href={`/app/practice/${q.id}`} className="min-w-0 hover:underline">
                        <MathText text={q.text} />
                      </Link>
                      <BookmarkButton questionId={String(q.id)} initial={bookmarkedIds.has(String(q.id))} />
                    </div>
                    <p className="text-muted-foreground mt-2 flex flex-wrap items-center gap-2 text-xs">
                      <span>
                        {typeof q.topic === 'object' ? q.topic?.name : ''} · {q.difficulty} · {q.marks} mark{q.marks === 1 ? '' : 's'}
                        {q.year ? ` · ${q.year}` : ''}
                        {typeof q.board === 'object' && q.board?.name ? ` · ${q.board.name}` : ''}
                      </span>
                      {completed && (
                        <Badge variant="success" className="gap-1">
                          <CheckCircle2 className="size-3" aria-hidden="true" /> Completed
                        </Badge>
                      )}
                      <ImportanceBadge
                        importance={resolveImportanceDisplay({
                          isImportant: q.isImportant,
                          yearsSeen: q.yearsSeen,
                          timesSeen: q.timesSeen,
                          importanceScore: q.importanceScore,
                        })}
                      />
                    </p>
                    {topicId && (
                      <Link
                        href={`/app/practice/new?topics=${encodeURIComponent(topicId)}`}
                        className="mt-2 inline-block text-sm font-medium underline underline-offset-2"
                      >
                        Practise this topic
                      </Link>
                    )}
                  </CardContent>
                </Card>
              </li>
            )
          })}
        </ul>
      )}

      <div className="mt-6 flex gap-3">
        {res.hasPrevPage && (
          <Link href={pageLink(page - 1)} className="inline-flex min-h-11 items-center rounded-md border px-4 py-2 text-sm font-medium hover:bg-accent">
            Previous
          </Link>
        )}
        {res.hasNextPage && (
          <Link href={pageLink(page + 1)} className="inline-flex min-h-11 items-center rounded-md border px-4 py-2 text-sm font-medium hover:bg-accent">
            Next
          </Link>
        )}
      </div>
    </div>
  )
}
