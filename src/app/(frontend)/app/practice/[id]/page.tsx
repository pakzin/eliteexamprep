import Link from 'next/link'
import { notFound } from 'next/navigation'
import { PracticeForm } from '@/components/PracticeForm'
import { aiEnabled } from '@/lib/ai-gateway'
import { getSessionUser } from '@/lib/auth'
import { getLiveGrants } from '@/lib/grants'
import { getPayloadClient } from '@/lib/payload'
import { idOf } from '@/lib/access-rules'

export const dynamic = 'force-dynamic'


export default async function PracticePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await getSessionUser()
  if (!user || !user.organizationId) return null
  const payload = await getPayloadClient()
  const question: any = await payload.findByID({ collection: 'questions', id, depth: 2, overrideAccess: true }).catch(() => null)
  if (!question || !question.isActive) notFound()

  // Server-side access check, mirroring the marking route: the
  // question's subject must be covered by a live grant. The marking
  // route re-checks, so a direct URL cannot leak an ungranted question.
  const grants = await getLiveGrants(payload, user.organizationId)
  const subjectId = idOf(question.subject) ?? idOf(question.topic?.subject)
  if (!grants.some((g) => g.subjectId === subjectId)) {
    return (
      <div>
        <h1 className="text-2xl font-bold">Not available</h1>
        <p className="mt-2 text-slate-600">Your organization does not have access to this question.</p>
        <Link href="/app/library" className="text-indigo-600 underline">Back to the library</Link>
      </div>
    )
  }

  return (
    <div className="max-w-2xl">
      <Link href="/app/library" className="text-sm text-indigo-600 underline">← Back to library</Link>
      <h1 className="mt-3 text-2xl font-bold">Practice</h1>
      <div className="mt-4 rounded-lg bg-white p-5 ring-1 ring-slate-200">
        <PracticeForm
          aiEnabled={aiEnabled()}
          question={{
            id: String(question.id),
            slug: question.slug,
            text: question.text,
            answerType: question.answerType,
            options: question.options ?? [],
            hints: question.hints ?? [],
            marks: question.marks,
            difficulty: question.difficulty,
          }}
        />
        {(question.images ?? []).length > 0 && (
          <div className="mt-4 space-y-3">
            {question.images.map((img: any, i: number) => {
              const url = img?.cloudinarySecureUrl ?? img?.url
              return url ? <img key={i} src={url} alt={img?.alt ?? ''} className="max-w-full rounded" /> : null
            })}
          </div>
        )}
      </div>
    </div>
  )
}
