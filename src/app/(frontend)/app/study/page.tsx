import Link from 'next/link'
import { ArrowLeft, BookOpen, CheckCircle2 } from 'lucide-react'
import { kindLabels } from '@/lib/learning-content'
import { bestAttempt, newestAttempts, scorePercent } from '@/lib/learning-content'
import { getSessionUser } from '@/lib/auth'
import { getPayloadClient } from '@/lib/payload'
import { loadPastPapers, loadStudyResources, type StudyResourceView } from '@/lib/study'
import { browseRowLabel, type PastPaperYearGroup } from '@/lib/past-papers'
import { idOf } from '@/lib/access-rules'
import { buildSubjectCards, type SubjectCardKind } from '@/lib/subject-cards'
import { PageHeader } from '@/components/app/PageHeader'
import { EmptyState } from '@/components/app/States'
import { SubjectMotif, EmptyStateArt } from '@/components/SpotArt'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { cn } from '@/lib/utils'

export const dynamic = 'force-dynamic'

const KIND_CHIPS: { value: '' | SubjectCardKind; label: string }[] = [
  { value: '', label: 'All types' },
  { value: 'lecture', label: 'Lectures' },
  { value: 'notes', label: 'Notes' },
  { value: 'quiz', label: 'Quizzes' },
  { value: 'paper', label: 'Past papers' },
]

const COUNT_LABELS: Record<SubjectCardKind, string> = {
  lecture: 'lectures',
  notes: 'notes',
  quiz: 'quizzes',
  paper: 'past papers',
}

function chipHref(subjectId: string | undefined, kind: '' | SubjectCardKind): string {
  const params = new URLSearchParams()
  if (subjectId) params.set('subject', subjectId)
  if (kind) params.set('kind', kind)
  const query = params.toString()
  return query ? `/app/study?${query}` : '/app/study'
}

export default async function StudyLibraryPage({
  searchParams,
}: {
  searchParams: Promise<{ kind?: string; subject?: string }>
}) {
  const params = await searchParams
  const user = await getSessionUser()
  if (!user || !user.organizationId) return null
  const payload = await getPayloadClient()

  const kind = (KIND_CHIPS.some((c) => c.value === params.kind) ? params.kind : '') as '' | SubjectCardKind
  const { resources, subjects } = await loadStudyResources(payload, user)
  const completions: any[] = (
    await payload.find({ collection: 'completions', where: { user: { equals: user.id } }, limit: 500, depth: 0, overrideAccess: true })
  ).docs
  const completedIds = new Set(
    completions.map((c) => idOf(c.content)).filter((id): id is string => id !== null),
  )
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

  const cards = buildSubjectCards({
    subjects,
    resources: resources.map((r) => ({ id: r.id, kind: r.kind, subjectId: r.subject?.id ?? null })),
    completedIds,
    attemptedIds: new Set(attemptsByContent.keys()),
  })
  const selectedSubject = params.subject ? subjects.find((s) => s.id === params.subject) : undefined
  const pastPaperGroups: PastPaperYearGroup[] = selectedSubject
    ? await loadPastPapers(payload, user, selectedSubject.id)
    : []
  const subjectParamInvalid = Boolean(params.subject) && !selectedSubject
  const visible = selectedSubject
    ? resources.filter((r) => r.subject?.id === selectedSubject.id && (kind === '' || r.kind === kind))
    : []

  return (
    <div>
      <PageHeader
        title="Study library"
        description="Lectures, notes, quizzes and past papers for your exams. Quiz answers stay hidden until you submit."
        breadcrumbs={[
          { label: 'Today', href: '/app' },
          { label: 'Study library' },
        ]}
      />

      {selectedSubject ? (
        <div>
          <Link
            href="/app/study"
            data-testid="study-back"
            className="inline-flex items-center gap-1.5 text-sm font-medium underline underline-offset-2"
          >
            <ArrowLeft className="size-4" aria-hidden="true" /> All subjects
          </Link>
          <div className="mt-4 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h2 className="text-2xl font-bold tracking-tight">{selectedSubject.name}</h2>
            {selectedSubject.qualificationName && (
              <p className="text-muted-foreground text-sm">
                {[selectedSubject.qualificationName, selectedSubject.boardName].filter(Boolean).join(' · ')}
              </p>
            )}
          </div>

          <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Filter by type">
            {KIND_CHIPS.map((chip) => {
              const active = kind === chip.value
              return (
                <Link
                  key={chip.value || 'all'}
                  href={chipHref(selectedSubject.id, chip.value)}
                  aria-pressed={active}
                  data-testid="kind-chip"
                  className={cn(
                    'inline-flex min-h-9 items-center rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors',
                    active
                      ? 'border-foreground bg-foreground text-background'
                      : 'border-border bg-card hover:bg-accent',
                  )}
                >
                  {chip.label}
                </Link>
              )
            })}
          </div>

          <p className="text-muted-foreground mt-4 text-sm tnum">
            {visible.length} item{visible.length === 1 ? '' : 's'}
          </p>

          {visible.length === 0 ? (
            <div className="mt-3">
              <EmptyState
                art={<EmptyStateArt />}
                title="Nothing here yet"
                description="No published content matches this filter. Try another type, or browse a different subject."
                actionLabel="All subjects"
                actionHref="/app/study"
              />
            </div>
          ) : (
            <ul className="mt-3 space-y-3">
              {visible.map((r) => (
                <StudyItemRow
                  key={r.id}
                  r={r}
                  done={completedIds.has(r.id)}
                  mine={attemptsByContent.get(r.id) ?? []}
                />
              ))}
            </ul>
          )}

          {pastPaperGroups.length > 0 && (
            <section className="mt-8" aria-label="Past paper PDFs">
              <h3 className="text-lg font-semibold">Past paper PDFs</h3>
              <p className="text-muted-foreground mt-1 text-sm">
                Original exam papers from the publisher&apos;s site — separate from the practice papers above.
                Papers open in a new tab; the PDF itself is not hosted here.
              </p>
              {pastPaperGroups.map((yearGroup) => (
                <div key={yearGroup.year} data-testid="past-paper-group" className="mt-4">
                  <h4 className="text-base font-semibold tnum">{yearGroup.year}</h4>
                  {yearGroup.sessions.map((sessionGroup) => (
                    <div key={sessionGroup.session} className="mt-2">
                      <h5 className="text-muted-foreground text-sm font-medium">{sessionGroup.sessionLabel}</h5>
                      <ul className="mt-1 space-y-2">
                        {sessionGroup.papers.map((paper) => (
                          <li key={paper.id}>
                            <Card>
                              <CardContent className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-sm">
                                  {browseRowLabel(paper)}
                                  {paper.pages ? <span className="text-muted-foreground"> · {paper.pages} pages</span> : null}
                                </span>
                                <span className="flex flex-wrap items-center gap-3">
                                  {paper.pairedSourceUrl && (
                                    <a
                                      href={paper.pairedSourceUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      data-testid="past-paper-paired-link"
                                      className="text-sm font-medium underline underline-offset-2"
                                    >
                                      {paper.type === 'qp' ? 'Mark scheme' : 'Question paper'}
                                    </a>
                                  )}
                                  <a
                                    href={paper.sourceUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    data-testid="past-paper-link"
                                    className="text-sm font-medium underline underline-offset-2"
                                  >
                                    Open PDF
                                  </a>
                                </span>
                              </CardContent>
                            </Card>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              ))}
            </section>
          )}
        </div>
      ) : subjectParamInvalid ? (
        <div className="mt-3">
          <EmptyState
            art={<EmptyStateArt />}
            title="That subject isn't available"
            description="Your organization has no live access to this subject right now. Pick one below."
            actionLabel="All subjects"
            actionHref="/app/study"
          />
        </div>
      ) : (
        <div>
          <h2 className="text-lg font-semibold">Pick a subject</h2>
          {cards.length === 0 ? (
            <div className="mt-3">
              <EmptyState
                art={<EmptyStateArt />}
                title="Nothing published yet"
                description="Your organization has no live exam access right now, or no study content has been published for it yet. Check back soon — or ask your teacher."
              />
            </div>
          ) : (
            <ul className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {cards.map((card) => {
                const countParts = (Object.keys(COUNT_LABELS) as SubjectCardKind[])
                  .filter((k) => card.counts[k] > 0)
                  .map((k) => `${card.counts[k]} ${COUNT_LABELS[k]}`)
                return (
                  <li key={card.subjectId}>
                    <Link
                      href={`/app/study?subject=${encodeURIComponent(card.subjectId)}`}
                      data-testid="subject-card"
                      aria-label={`${card.subjectName}${card.examLabel ? `, ${card.examLabel}` : ''}, ${card.total} items`}
                      className="block h-full rounded-xl transition-shadow hover:shadow-md focus-visible:shadow-md"
                    >
                      <Card className="h-full gap-3 py-5">
                        <CardContent className="flex h-full flex-col gap-3">
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <p className="text-lg leading-snug font-semibold">{card.subjectName}</p>
                              {card.examLabel && <p className="text-muted-foreground mt-0.5 text-sm">{card.examLabel}</p>}
                            </div>
                            <span className="text-muted-foreground shrink-0 [&_svg]:h-12 [&_svg]:w-auto" aria-hidden="true">
                              <SubjectMotif motif={card.motif} />
                            </span>
                          </div>
                          <p className="text-muted-foreground text-sm tnum">
                            {countParts.length > 0 ? countParts.join(' · ') : 'Nothing published yet'}
                          </p>
                          {card.progressPercent !== null && (
                            <div className="mt-auto">
                              <Progress value={card.progressPercent} aria-label={`${card.progressPercent}% done`} />
                              <p className="text-muted-foreground mt-2 text-xs tnum">
                                {card.doneCount === 0
                                  ? 'Not started yet'
                                  : `${card.doneCount} of ${card.total} done · ${card.progressPercent}%`}
                              </p>
                            </div>
                          )}
                        </CardContent>
                      </Card>
                    </Link>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}

function StudyItemRow({
  r,
  done,
  mine,
}: {
  r: StudyResourceView
  done: boolean
  mine: { score: number; total: number; at: string }[]
}) {
  const content = r.content as any
  const questionCount = Array.isArray(content?.questions) ? content.questions.length : 0
  const latest = newestAttempts(mine)[0]
  const best = bestAttempt(mine)
  return (
    <li>
      <Card>
        <CardContent>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <Link href={`/app/study/${r.id}`} className="min-w-0 font-medium break-words hover:underline">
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
            className="mt-2 inline-block text-sm font-medium underline underline-offset-2"
          >
            {r.kind === 'quiz' ? 'Start quiz' : 'Open'}
          </Link>
        </CardContent>
      </Card>
    </li>
  )
}
