import Link from 'next/link'
import { Bookmark } from 'lucide-react'
import { BookmarkButton } from '@/components/BookmarkButton'
import { MathText } from '@/components/MathText'
import { getSessionUser } from '@/lib/auth'
import { getPayloadClient } from '@/lib/payload'
import { PageHeader } from '@/components/app/PageHeader'
import { EmptyState } from '@/components/app/States'
import { Card, CardContent } from '@/components/ui/card'

export const dynamic = 'force-dynamic'

export default async function BookmarksPage() {
  const user = await getSessionUser()
  if (!user) return null
  const payload = await getPayloadClient()
  const res: any = await payload.find({
    collection: 'bookmarks',
    where: { user: { equals: user.id } },
    limit: 100,
    depth: 2,
    overrideAccess: true,
  })
  return (
    <div>
      <PageHeader
        title="Bookmarks"
        description="Questions you saved from the library. Tap the bookmark again to remove one."
        breadcrumbs={[
          { label: 'Today', href: '/app' },
          { label: 'Bookmarks' },
        ]}
      />
      {res.docs.length === 0 ? (
        <EmptyState
          icon={Bookmark}
          title="No bookmarks yet"
          description="Bookmark questions from the library to find them here."
          actionLabel="Browse the library"
          actionHref="/app/library"
        />
      ) : (
        <ul className="mt-4 space-y-3">
          {res.docs.map((b: any) => (
            <li key={String(b.id)}>
              <Card>
                <CardContent>
                  <div className="flex items-start justify-between gap-3">
                    <Link href={`/app/practice/${b.question?.id ?? ''}`} className="min-w-0 hover:underline">
                      <MathText text={b.question?.text ?? ''} />
                    </Link>
                    {b.question?.id ? <BookmarkButton questionId={String(b.question.id)} initial /> : null}
                  </div>
                  <p className="text-muted-foreground mt-1 text-xs">
                    {b.question?.difficulty} · {b.question?.marks} mark{b.question?.marks === 1 ? '' : 's'}
                  </p>
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
