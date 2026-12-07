import Link from 'next/link'
import { kindLabels } from '@/lib/learning-content'
import { formatDate } from '@/lib/format-date'
import { getSessionUser } from '@/lib/auth'
import { getPayloadClient } from '@/lib/payload'
import { loadStudyResources } from '@/lib/study'

export const dynamic = 'force-dynamic'

/**
 * Portal study content: read-only list of the published lectures,
 * notes, quizzes and papers this organization has access to. Content
 * is authored and published by the super admin in the admin panel;
 * staff here can see what their students see (without quiz answer
 * keys, which are never rendered for non-admin roles).
 */
export default async function PortalContentPage({
  searchParams,
}: {
  searchParams: Promise<{ kind?: string; subject?: string }>
}) {
  const params = await searchParams
  const user = await getSessionUser()
  if (!user || !user.organizationId) return null
  const payload = await getPayloadClient()
  const { resources, subjects } = await loadStudyResources(payload, user, {
    kind: params.kind as 'lecture' | 'notes' | 'quiz' | 'paper' | undefined,
    subject: params.subject,
  })

  return (
    <div>
      <h1 className="text-2xl font-bold">Study content</h1>
      <p className="mt-1 text-sm text-slate-600">
        Published by the Elite Exam Prep team for the exams this organization has access to. To change what is
        published, contact the super admin team — content is managed in the admin panel, not here.
      </p>

      <form method="get" className="mt-6 flex flex-wrap gap-3">
        <label className="text-sm">
          Type{' '}
          <select name="kind" defaultValue={params.kind ?? ''} className="rounded-md bg-white px-2 py-1.5 ring-1 ring-slate-300">
            <option value="">All types</option>
            <option value="lecture">Lecture</option>
            <option value="notes">Notes</option>
            <option value="quiz">Quiz</option>
            <option value="paper">Past paper</option>
          </select>
        </label>
        <label className="text-sm">
          Subject{' '}
          <select name="subject" defaultValue={params.subject ?? ''} className="rounded-md bg-white px-2 py-1.5 ring-1 ring-slate-300">
            <option value="">All subjects</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        </label>
        <button type="submit" className="rounded-md bg-indigo-600 px-3 py-1.5 text-sm text-white">Filter</button>
        <Link href="/portal/content" className="rounded-md bg-white px-3 py-1.5 text-sm ring-1 ring-slate-300">Clear</Link>
      </form>

      {resources.length === 0 ? (
        <p className="mt-4 text-sm text-slate-500">No published study content for these filters.</p>
      ) : (
        <ul className="mt-4 space-y-3">
          {resources.map((r) => {
            const content = r.content as any
            const questionCount = Array.isArray(content?.questions) ? content.questions.length : 0
            return (
              <li key={r.id} className="rounded-lg bg-white p-4 ring-1 ring-slate-200">
                <div className="flex items-start justify-between gap-3">
                  <span className="font-medium">{r.title}</span>
                  <span className="shrink-0 rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700">
                    {kindLabels[r.kind as keyof typeof kindLabels] ?? r.kind}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  {r.subject?.name ?? ''}
                  {r.lecture ? ` · ${r.lecture.title}` : ''}
                  {r.year ? ` · ${r.year}` : ''}
                  {questionCount ? ` · ${questionCount} question${questionCount === 1 ? '' : 's'}` : ''}
                  {` · revision ${r.revision}`}
                  {r.publishedAt ? ` · published ${formatDate(r.publishedAt)}` : ''}
                </p>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
