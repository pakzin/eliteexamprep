import Link from 'next/link'
import { notFound } from 'next/navigation'
import { PracticeForm } from '@/components/PracticeForm'
import { Card, CardContent } from '@/components/ui/card'
import { PageHeader } from '@/components/app/PageHeader'
import { aiEnabled } from '@/lib/ai-gateway'
import { resolveImportanceDisplay } from '@/lib/question-importance'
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
        <PageHeader title="Not available" description="Your organization does not have access to this question." />
        <Link href="/app/library" className="text-sm font-medium underline underline-offset-2">
          Back to the library
        </Link>
      </div>
    )
  }

  return (
    <div className="max-w-2xl">
      <PageHeader
        title="Practice"
        description="Answer the question below. Hints appear one at a time, and the worked solution shows after you submit."
        breadcrumbs={[
          { label: 'Today', href: '/app' },
          { label: 'Library', href: '/app/library' },
          { label: 'Practice' },
        ]}
      />
      <Card>
        <CardContent>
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
              images: question.images ?? [],
              importance: resolveImportanceDisplay({
                isImportant: question.isImportant,
                yearsSeen: question.yearsSeen,
                timesSeen: question.timesSeen,
                importanceScore: question.importanceScore,
              }),
            }}
          />
        </CardContent>
      </Card>
    </div>
  )
}
