import Link from 'next/link'
import { MathText } from '@/components/MathText'
import { getSessionUser } from '@/lib/auth'
import { getPayloadClient } from '@/lib/payload'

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
      <h1 className="text-2xl font-bold">Bookmarks</h1>
      {res.docs.length === 0 ? (
        <p className="mt-2 text-slate-600">No bookmarks yet. Bookmark questions from the library to find them here.</p>
      ) : (
        <ul className="mt-4 space-y-3">
          {res.docs.map((b: any) => (
            <li key={String(b.id)} className="rounded-lg bg-white p-4 ring-1 ring-slate-200">
              <Link href={`/app/practice/${b.question?.id ?? ''}`} className="hover:underline">
                <MathText text={b.question?.text ?? ''} />
              </Link>
              <p className="mt-1 text-xs text-slate-500">{b.question?.difficulty} · {b.question?.marks} mark{b.question?.marks === 1 ? '' : 's'}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
