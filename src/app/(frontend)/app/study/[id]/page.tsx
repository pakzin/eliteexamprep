import Link from 'next/link'
import { notFound } from 'next/navigation'
import { StudyCompleteButton } from '@/components/StudyCompleteButton'
import { StudyQuizRunner } from '@/components/StudyQuizRunner'
import { MathBlock, MathText } from '@/components/MathText'
import { kindLabels } from '@/lib/learning-content'
import { getSessionUser } from '@/lib/auth'
import { getPayloadClient } from '@/lib/payload'
import { loadStudyResources } from '@/lib/study'

export const dynamic = 'force-dynamic'

export default async function StudyDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await getSessionUser()
  if (!user || !user.organizationId) return null
  const payload = await getPayloadClient()
  const { resources } = await loadStudyResources(payload, user, { id })
  const resource = resources[0]
  if (!resource) notFound()

  const completions: any[] = (
    await payload.find({
      collection: 'completions',
      where: { and: [{ user: { equals: user.id } }, { content: { equals: id } }] },
      limit: 1,
      depth: 0,
      overrideAccess: true,
    })
  ).docs
  const completed = completions.length > 0
  const content = resource.content as any

  return (
    <div>
      <Link href="/app/study" className="text-sm font-medium underline underline-offset-2">← Back to study library</Link>
      <h1 className="mt-2 text-2xl font-bold">{resource.title}</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        {kindLabels[resource.kind as keyof typeof kindLabels] ?? resource.kind}
        {resource.subject?.name ? ` · ${resource.subject.name}` : ''}
        {resource.lecture ? ` · ${resource.lecture.title}` : ''}
        {resource.year ? ` · ${resource.year}` : ''}
        {resource.topic ? ` · ${resource.topic.name}` : ''}
        {' · '}Revision {resource.revision}
      </p>

      {content?.description && (
        <p className="mt-3 text-muted-foreground"><MathText text={content.description} /></p>
      )}

      {resource.kind === 'lecture' && (
        <div className="mt-6 rounded-lg bg-card p-4 ring-1 ring-border">
          {content?.videoUrl && (
            <p>
              <a href={content.videoUrl} target="_blank" rel="noreferrer" className="font-medium underline underline-offset-2">
                Watch the lecture video ↗
              </a>
            </p>
          )}
          {content?.transcript && (
            <div className="mt-3">
              <h2 className="font-semibold">Transcript</h2>
              <MathBlock text={content.transcript} className="mt-1 text-sm leading-relaxed " />
            </div>
          )}
          <div className="mt-4">
            <StudyCompleteButton contentId={resource.id} revision={resource.revision} initialCompleted={completed} />
          </div>
        </div>
      )}

      {resource.kind === 'notes' && (
        <div className="mt-6 rounded-lg bg-card p-4 ring-1 ring-border">
          <MathBlock text={content?.body ?? ''} className="text-sm leading-relaxed" />
          <div className="mt-4">
            <StudyCompleteButton contentId={resource.id} revision={resource.revision} initialCompleted={completed} />
          </div>
        </div>
      )}

      {resource.kind === 'paper' && (
        <div className="mt-6 space-y-3">
          {content?.instructions && (
            <div className="rounded-lg bg-card p-4 ring-1 ring-border">
              <h2 className="font-semibold">Instructions</h2>
              <MathBlock text={content.instructions} className="mt-1 text-sm leading-relaxed" />
            </div>
          )}
          {(content?.questions ?? []).map((q: any, i: number) => (
            <div key={i} className="rounded-lg bg-card p-4 ring-1 ring-border">
              <p className="text-sm font-semibold">
                {q.label ? `${q.label} · ` : `Question ${i + 1} · `}{q.marks} mark{q.marks === 1 ? '' : 's'}
                {q.pages?.length ? ` · pages ${q.pages.join(', ')}` : ''}
              </p>
              <MathBlock text={q.text} className="mt-2 text-sm leading-relaxed" />
              {(q.subparts ?? []).map((part: any, pi: number) => (
                <div key={pi} className="mt-3 border-l-2 border-border pl-3">
                  <p className="text-sm font-medium">
                    {part.label} · {part.marks} mark{part.marks === 1 ? '' : 's'}
                    {part.pages?.length ? ` · pages ${part.pages.join(', ')}` : ''}
                  </p>
                  <MathBlock text={part.text} className="mt-1 text-sm leading-relaxed" />
                </div>
              ))}
            </div>
          ))}
          {resource.sourceFile?.url && (
            <p className="text-sm">
              <a href={resource.sourceFile.url} target="_blank" rel="noreferrer" className="font-medium underline underline-offset-2">
                Original paper file ↗
              </a>
            </p>
          )}
        </div>
      )}

      {resource.kind === 'quiz' && (
        <div className="mt-6">
          <StudyQuizRunner
            contentId={resource.id}
            revision={resource.revision}
            questions={(content?.questions ?? []).map((q: any) => ({
              text: q.text,
              options: q.options ?? [],
              pages: q.pages,
            }))}
          />
        </div>
      )}
    </div>
  )
}
