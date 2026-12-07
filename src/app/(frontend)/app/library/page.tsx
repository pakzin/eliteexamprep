import Link from 'next/link'
import { BookmarkButton } from '@/components/BookmarkButton'
import { MathText } from '@/components/MathText'
import { getSessionUser } from '@/lib/auth'
import { getAccessibleTopicIds, getLiveGrants } from '@/lib/grants'
import { getPayloadClient } from '@/lib/payload'
import { idOf } from '@/lib/access-rules'

export const dynamic = 'force-dynamic'


export default async function LibraryPage({
  searchParams,
}: {
  searchParams: Promise<{ board?: string; topic?: string; year?: string; difficulty?: string; page?: string }>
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

  const page = Math.max(1, Number(params.page ?? 1) || 1)
  const where: Record<string, unknown> = { isActive: { equals: true } }
  if (topicIds.length === 0) {
    return (
      <div>
        <h1 className="text-2xl font-bold">Resource library</h1>
        <p className="mt-2 text-slate-600">Your organization has no active exam access right now. Ask your teacher or institute manager.</p>
      </div>
    )
  }
  where.topic = { in: topicIds }
  if (params.topic) where.topic = { equals: params.topic }
  if (params.difficulty) where.difficulty = { equals: params.difficulty }
  if (params.year) where.year = { equals: Number(params.year) }
  if (params.board) where.board = { equals: params.board }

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
    if (params.board) sp.set('board', params.board)
    if (params.topic) sp.set('topic', params.topic)
    if (params.year) sp.set('year', params.year)
    if (params.difficulty) sp.set('difficulty', params.difficulty)
    sp.set('page', String(p))
    return `/app/library?${sp.toString()}`
  }
  const years = [...new Set(res.docs.map((d: any) => d.year).filter((y: unknown) => typeof y === 'number'))].sort((a, b) => Number(b) - Number(a))

  return (
    <div>
      <h1 className="text-2xl font-bold">Resource library</h1>
      <p className="mt-1 text-sm text-slate-600">
        Only exams your organization has access to are shown
        {grants.map((g) => g.subjectName).filter(Boolean).join(', ') && `: ${[...new Set(grants.map((g) => g.subjectName))].join(', ')}`}.
      </p>

      <form method="get" className="mt-6 flex flex-wrap gap-3">
        <label className="text-sm">
          Board{' '}
          <select name="board" defaultValue={params.board ?? ''} className="rounded-md bg-white px-2 py-1.5 ring-1 ring-slate-300">
            <option value="">All boards</option>
            {boards.map((b) => (
              <option key={String(b.id)} value={String(b.id)}>{b.name}</option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          Topic{' '}
          <select name="topic" defaultValue={params.topic ?? ''} className="rounded-md bg-white px-2 py-1.5 ring-1 ring-slate-300">
            <option value="">All topics</option>
            {topics.map((t) => (
              <option key={String(t.id)} value={String(t.id)}>{t.name}</option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          Year{' '}
          <select name="year" defaultValue={params.year ?? ''} className="rounded-md bg-white px-2 py-1.5 ring-1 ring-slate-300">
            <option value="">All years</option>
            {years.map((y) => (
              <option key={String(y)} value={String(y)}>{String(y)}</option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          Difficulty{' '}
          <select name="difficulty" defaultValue={params.difficulty ?? ''} className="rounded-md bg-white px-2 py-1.5 ring-1 ring-slate-300">
            <option value="">All</option>
            <option value="easy">Easy</option>
            <option value="medium">Medium</option>
            <option value="hard">Hard</option>
          </select>
        </label>
        <button type="submit" className="rounded-md bg-indigo-600 px-3 py-1.5 text-sm text-white">Filter</button>
        <Link href="/app/library" className="rounded-md bg-white px-3 py-1.5 text-sm ring-1 ring-slate-300">Clear</Link>
      </form>

      <p className="mt-4 text-sm text-slate-500">{res.totalDocs} question{res.totalDocs === 1 ? '' : 's'} · page {res.page} of {res.totalPages}</p>
      <ul className="mt-3 space-y-3">
        {res.docs.map((q: any) => (
          <li key={String(q.id)} className="rounded-lg bg-white p-4 ring-1 ring-slate-200">
            <div className="flex items-start justify-between gap-3">
              <Link href={`/app/practice/${q.id}`} className="min-w-0 hover:underline">
                <MathText text={q.text} />
              </Link>
              <BookmarkButton questionId={String(q.id)} initial={bookmarkedIds.has(String(q.id))} />
            </div>
            <p className="mt-2 text-xs text-slate-500">
              {typeof q.topic === 'object' ? q.topic?.name : ''} · {q.difficulty} · {q.marks} mark{q.marks === 1 ? '' : 's'}
              {q.year ? ` · ${q.year}` : ''}{typeof q.board === 'object' && q.board?.name ? ` · ${q.board.name}` : ''}
            </p>
          </li>
        ))}
      </ul>

      <div className="mt-6 flex gap-3">
        {res.hasPrevPage && <Link href={pageLink(page - 1)} className="rounded-md bg-white px-3 py-1.5 text-sm ring-1 ring-slate-300">Previous</Link>}
        {res.hasNextPage && <Link href={pageLink(page + 1)} className="rounded-md bg-white px-3 py-1.5 text-sm ring-1 ring-slate-300">Next</Link>}
      </div>
    </div>
  )
}
