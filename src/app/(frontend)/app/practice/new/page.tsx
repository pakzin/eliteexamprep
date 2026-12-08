import { PageHeader } from '@/components/app/PageHeader'
import { EmptyState } from '@/components/app/States'
import { BookOpen } from 'lucide-react'
import { getSessionUser } from '@/lib/auth'
import { getLiveGrants } from '@/lib/grants'
import { getPayloadClient } from '@/lib/payload'
import { idOf } from '@/lib/access-rules'
import { PracticeNewForm } from '@/components/PracticeNewForm'

export const dynamic = 'force-dynamic'

export default async function PracticeNewPage({
  searchParams,
}: {
  searchParams: Promise<{ topic?: string; topics?: string }>
}) {
  const params = await searchParams
  const preselectedTopicIds = params.topics
    ? params.topics.split(',').map((t) => t.trim()).filter(Boolean)
    : params.topic
      ? [params.topic]
      : []
  const user = await getSessionUser()
  if (!user || !user.organizationId) return null
  const payload = await getPayloadClient()
  const grants = await getLiveGrants(payload, user.organizationId)
  const subjectIds = [...new Set(grants.map((g) => g.subjectId).filter(Boolean))]

  const subjects: any[] = subjectIds.length
    ? (
        await payload.find({
          collection: 'subjects',
          where: { id: { in: subjectIds } },
          limit: 100,
          depth: 0,
          overrideAccess: true,
        })
      ).docs
    : []
  const topics: any[] = subjectIds.length
    ? (
        await payload.find({
          collection: 'topics',
          where: { subject: { in: subjectIds } },
          limit: 500,
          depth: 0,
          overrideAccess: true,
        })
      ).docs
    : []

  // Due reviews, grouped by subject, for the review start buttons.
  const due: any[] = (
    await payload.find({
      collection: 'reviewItems',
      where: {
        and: [{ student: { equals: user.id } }, { dueAt: { less_than_equal: new Date().toISOString() } }],
      },
      limit: 500,
      depth: 1,
      overrideAccess: true,
    })
  ).docs
  const reviewBySubjectMap = new Map<string, number>()
  for (const d of due) {
    const subjectId = idOf(d.question?.topic?.subject) ?? idOf(d.question?.subject)
    if (subjectId) reviewBySubjectMap.set(subjectId, (reviewBySubjectMap.get(subjectId) ?? 0) + 1)
  }
  const reviewBySubject = [...reviewBySubjectMap.entries()]
    .map(([subjectId, dueCount]) => ({
      subjectId,
      subjectName: subjects.find((s) => String(s.id) === subjectId)?.name ?? 'Subject',
      due: dueCount,
    }))
    .filter((s) => subjects.some((x) => String(x.id) === s.subjectId))

  const formSubjects = subjects.map((s) => ({
    id: String(s.id),
    name: s.name,
    topics: topics
      .filter((t) => idOf(t.subject) === String(s.id))
      .map((t) => ({ id: String(t.id), name: t.name })),
  }))

  return (
    <div className="max-w-2xl">
      <PageHeader
        title="Start a practice session"
        description="Pick a subject and topics. Questions are weighted towards your weakest topics, and questions you answered correctly in the last 7 days are held back when there are alternatives."
        breadcrumbs={[
          { label: 'Today', href: '/app' },
          { label: 'Start a practice session' },
        ]}
      />
      {formSubjects.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title="No live exam access"
          description="Your organization has no live exam access right now. Contact your teacher."
        />
      ) : (
        <PracticeNewForm subjects={formSubjects} preselectedTopicIds={preselectedTopicIds} reviewBySubject={reviewBySubject} />
      )}
    </div>
  )
}
