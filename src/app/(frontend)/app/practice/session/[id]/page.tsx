import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { getSessionUser } from '@/lib/auth'
import { getPayloadClient } from '@/lib/payload'
import { idOf } from '@/lib/access-rules'
import { aiEnabled } from '@/lib/ai-gateway'
import { publicSessionQuestion } from '@/lib/sessions'
import { SessionRunner } from '@/components/SessionRunner'

export const dynamic = 'force-dynamic'

export default async function SessionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await getSessionUser()
  if (!user || !user.organizationId) return null
  const payload = await getPayloadClient()
  const session: any = await payload
    .findByID({ collection: 'practiceSessions', id, depth: 1, overrideAccess: true })
    .catch(() => null)
  if (!session || idOf(session.student) !== user.id) notFound()

  if (session.status === 'completed') redirect(`/app/practice/session/${id}/summary`)

  const questionIds: string[] = Array.isArray(session.questionIds) ? session.questionIds : []
  const questions: any[] = []
  for (const qid of questionIds) {
    const q: any = await payload.findByID({ collection: 'questions', id: qid, depth: 2, overrideAccess: true }).catch(() => null)
    if (q) questions.push(q)
  }
  const timed = session.mode === 'timed'
  const remainingSeconds =
    timed && session.timeLimitSeconds
      ? Math.max(0, Math.floor((new Date(session.startedAt).getTime() + session.timeLimitSeconds * 1000 - Date.now()) / 1000))
      : null

  return (
    <div className="max-w-2xl">
      <Link href="/app/practice/new" className="text-sm text-indigo-600 underline">
        ← New session
      </Link>
      <h1 className="mt-3 text-2xl font-bold">
        {modeLabel(session.mode)} session
        {typeof session.subject === 'object' && session.subject?.name ? ` · ${session.subject.name}` : ''}
      </h1>
      <div className="mt-4">
        <SessionRunner
          sessionId={String(session.id)}
          mode={session.mode}
          initialIndex={session.currentIndex ?? 0}
          initialRemainingSeconds={remainingSeconds}
          timeLimitSeconds={session.timeLimitSeconds ?? null}
          questions={questions.map((q) => publicSessionQuestion(q, { timed }))}
          summaryHref={`/app/practice/session/${id}/summary`}
          aiEnabled={aiEnabled()}
        />
      </div>
    </div>
  )
}

function modeLabel(mode: string): string {
  if (mode === 'timed') return 'Timed'
  if (mode === 'review') return 'Review'
  return 'Practice'
}
