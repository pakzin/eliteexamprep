'use client'

import React from 'react'
import { useRouter } from 'next/navigation'

interface SubjectOption {
  id: string
  name: string
  topics: { id: string; name: string }[]
}

export function PracticeNewForm({
  subjects,
  preselectedTopicId,
  reviewBySubject,
}: {
  subjects: SubjectOption[]
  preselectedTopicId?: string
  reviewBySubject: { subjectId: string; subjectName: string; due: number }[]
}) {
  const router = useRouter()
  const [subjectId, setSubjectId] = React.useState(subjects[0]?.id ?? '')
  const [topicIds, setTopicIds] = React.useState<string[]>(preselectedTopicId ? [preselectedTopicId] : [])
  const [length, setLength] = React.useState<'5' | '10' | '20'>('10')
  const [mode, setMode] = React.useState<'practice' | 'timed'>('practice')
  const [submitting, setSubmitting] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  const subject = subjects.find((s) => s.id === subjectId)

  function toggleTopic(id: string) {
    setTopicIds((prev) => (prev.includes(id) ? prev.filter((t) => t !== id) : [...prev, id]))
  }

  async function start(selectedMode: 'practice' | 'timed' | 'review', topics: string[], len: string) {
    setError(null)
    setSubmitting(true)
    try {
      const res = await fetch('/api/app/sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subjectId, topicIds: topics, length: len, mode: selectedMode }),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error ?? 'Could not start a session.')
        return
      }
      router.push(`/app/practice/session/${data.sessionId}`)
    } catch {
      setError('Could not reach the server. Try again.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div>
      {reviewBySubject.length > 0 && (
        <div className="mb-6 rounded-lg bg-indigo-50 p-4 ring-1 ring-indigo-200">
          <p className="font-medium">
            {reviewBySubject.reduce((n, s) => n + s.due, 0)} question{reviewBySubject.reduce((n, s) => n + s.due, 0) === 1 ? '' : 's'} due for review
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {reviewBySubject.map((s) => (
              <button
                key={s.subjectId}
                type="button"
                disabled={submitting}
                onClick={() => {
                  const topics = subjects.find((x) => x.id === s.subjectId)?.topics.map((t) => t.id) ?? []
                  setSubjectId(s.subjectId)
                  start('review', topics, '10')
                }}
                className="min-h-[44px] rounded-md bg-indigo-600 px-3 py-2 text-sm text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                Review {s.subjectName} ({s.due} due)
              </button>
            ))}
          </div>
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault()
          start(mode, topicIds, length)
        }}
        className="space-y-6"
      >
        <div>
          <label htmlFor="subject" className="block text-sm font-medium">
            Subject
          </label>
          <select
            id="subject"
            value={subjectId}
            onChange={(e) => {
              setSubjectId(e.target.value)
              setTopicIds([])
            }}
            className="mt-1 w-full max-w-md rounded-md bg-white px-3 py-2 ring-1 ring-slate-300"
          >
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>

        <fieldset>
          <legend className="text-sm font-medium">Topics (choose one or more)</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {(subject?.topics ?? []).map((t) => (
              <label key={t.id} className="flex min-h-[44px] items-center gap-2 rounded-md bg-white px-3 py-2 ring-1 ring-slate-300 hover:ring-indigo-300">
                <input type="checkbox" checked={topicIds.includes(t.id)} onChange={() => toggleTopic(t.id)} />
                {t.name}
              </label>
            ))}
          </div>
          {(subject?.topics ?? []).length === 0 && <p className="mt-2 text-sm text-slate-500">No topics in this subject yet.</p>}
        </fieldset>

        <fieldset>
          <legend className="text-sm font-medium">Length</legend>
          <div className="mt-2 flex gap-2">
            {(['5', '10', '20'] as const).map((n) => (
              <label key={n} className="flex min-h-[44px] items-center gap-2 rounded-md bg-white px-3 py-2 ring-1 ring-slate-300">
                <input type="radio" name="length" value={n} checked={length === n} onChange={() => setLength(n)} />
                {n} questions
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend className="text-sm font-medium">Mode</legend>
          <div className="mt-2 flex gap-2">
            <label className="flex min-h-[44px] items-center gap-2 rounded-md bg-white px-3 py-2 ring-1 ring-slate-300">
              <input type="radio" name="mode" value="practice" checked={mode === 'practice'} onChange={() => setMode('practice')} />
              Practice (hints on)
            </label>
            <label className="flex min-h-[44px] items-center gap-2 rounded-md bg-white px-3 py-2 ring-1 ring-slate-300">
              <input type="radio" name="mode" value="timed" checked={mode === 'timed'} onChange={() => setMode('timed')} />
              Timed (no hints, 1.2 min per mark)
            </label>
          </div>
        </fieldset>

        {error && (
          <p className="text-sm text-red-600" role="alert">
            {error}
          </p>
        )}
        <button type="submit" disabled={submitting || topicIds.length === 0} className="min-h-[44px] rounded-md bg-indigo-600 px-4 py-2 text-white hover:bg-indigo-700 disabled:opacity-50">
          {submitting ? 'Building your session…' : 'Start practice'}
        </button>
      </form>
    </div>
  )
}
