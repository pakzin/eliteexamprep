'use client'

import React from 'react'
import { useRouter } from 'next/navigation'

interface ClassOption {
  id: string
  name: string
}

interface TopicOption {
  id: string
  name: string
  subjectName: string
}

interface StudyOption {
  id: string
  title: string
  kind: string
}

export function AssignmentForm({
  classes,
  topics,
  studyItems,
}: {
  classes: ClassOption[]
  topics: TopicOption[]
  studyItems: StudyOption[]
}) {
  const router = useRouter()
  const [classId, setClassId] = React.useState(classes[0]?.id ?? '')
  const [title, setTitle] = React.useState('')
  const [type, setType] = React.useState<'topicPractice' | 'quiz' | 'studyItem'>('topicPractice')
  const [topicIds, setTopicIds] = React.useState<string[]>([])
  const [quizId, setQuizId] = React.useState('')
  const [studyItemId, setStudyItemId] = React.useState('')
  const [questionCount, setQuestionCount] = React.useState(10)
  const [dueAt, setDueAt] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  const quizzes = studyItems.filter((s) => s.kind === 'quiz')
  const items = studyItems.filter((s) => s.kind !== 'quiz')

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setBusy(true)
    try {
      const res = await fetch('/api/app/assignments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ classId, title, type, topicIds, quizId: quizId || undefined, studyItemId: studyItemId || undefined, questionCount, dueAt }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) {
        setError(data?.error ?? 'Could not create the assignment.')
        return
      }
      router.refresh()
      setTitle('')
      setTopicIds([])
    } catch {
      setError('Could not reach the server.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="mt-4 space-y-4 rounded-lg bg-white p-4 ring-1 ring-slate-200">
      <div>
        <label htmlFor="assignment-class" className="block text-sm font-medium">
          Class
        </label>
        <select id="assignment-class" value={classId} onChange={(e) => setClassId(e.target.value)} className="mt-1 w-full max-w-md rounded-md bg-white px-3 py-2 ring-1 ring-slate-300">
          {classes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="assignment-title" className="block text-sm font-medium">
          Title
        </label>
        <input id="assignment-title" value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={120} className="mt-1 w-full max-w-md rounded-md bg-white px-3 py-2 ring-1 ring-slate-300" />
      </div>
      <fieldset>
        <legend className="text-sm font-medium">Type</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {(
            [
              ['topicPractice', 'Topic practice'],
              ['quiz', 'Quiz'],
              ['studyItem', 'Study item'],
            ] as const
          ).map(([value, label]) => (
            <label key={value} className="flex min-h-[44px] items-center gap-2 rounded-md bg-white px-3 py-2 ring-1 ring-slate-300">
              <input type="radio" name="type" value={value} checked={type === value} onChange={() => setType(value)} />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      {type === 'topicPractice' && (
        <fieldset>
          <legend className="text-sm font-medium">Topics</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {topics.map((t) => (
              <label key={t.id} className="flex min-h-[44px] items-center gap-2 rounded-md bg-white px-3 py-2 ring-1 ring-slate-300">
                <input
                  type="checkbox"
                  checked={topicIds.includes(t.id)}
                  onChange={() => setTopicIds((prev) => (prev.includes(t.id) ? prev.filter((x) => x !== t.id) : [...prev, t.id]))}
                />
                {t.name} {t.subjectName ? `· ${t.subjectName}` : ''}
              </label>
            ))}
          </div>
          <label className="mt-3 block text-sm font-medium">
            Questions per session{' '}
            <input type="number" min={1} max={50} value={questionCount} onChange={(e) => setQuestionCount(Number(e.target.value))} className="mt-1 w-24 rounded-md bg-white px-3 py-2 ring-1 ring-slate-300" />
          </label>
        </fieldset>
      )}
      {type === 'quiz' && (
        <div>
          <label htmlFor="assignment-quiz" className="block text-sm font-medium">
            Quiz
          </label>
          <select id="assignment-quiz" value={quizId} onChange={(e) => setQuizId(e.target.value)} className="mt-1 w-full max-w-md rounded-md bg-white px-3 py-2 ring-1 ring-slate-300">
            <option value="">Choose a quiz…</option>
            {quizzes.map((q) => (
              <option key={q.id} value={q.id}>
                {q.title}
              </option>
            ))}
          </select>
        </div>
      )}
      {type === 'studyItem' && (
        <div>
          <label htmlFor="assignment-study" className="block text-sm font-medium">
            Study item
          </label>
          <select id="assignment-study" value={studyItemId} onChange={(e) => setStudyItemId(e.target.value)} className="mt-1 w-full max-w-md rounded-md bg-white px-3 py-2 ring-1 ring-slate-300">
            <option value="">Choose a lecture or notes item…</option>
            {items.map((q) => (
              <option key={q.id} value={q.id}>
                {q.title} ({q.kind})
              </option>
            ))}
          </select>
        </div>
      )}
      <div>
        <label htmlFor="assignment-due" className="block text-sm font-medium">
          Due date
        </label>
        <input id="assignment-due" type="date" value={dueAt} onChange={(e) => setDueAt(e.target.value)} required className="mt-1 rounded-md bg-white px-3 py-2 ring-1 ring-slate-300" />
      </div>
      {error && (
        <p className="text-sm text-red-600" role="alert">
          {error}
        </p>
      )}
      <button type="submit" disabled={busy} className="min-h-[44px] rounded-md bg-indigo-600 px-4 py-2 text-white hover:bg-indigo-700 disabled:opacity-50">
        {busy ? 'Creating…' : 'Create assignment'}
      </button>
    </form>
  )
}
