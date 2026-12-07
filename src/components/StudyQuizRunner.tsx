'use client'

import React from 'react'
import { MathText } from './MathText'

export interface RunnerQuestion {
  text: string
  options: string[]
  pages?: number[]
}

export interface QuizFeedbackItem {
  answerIndex: number
  explanation?: string
}

/**
 * Quiz runner: one question at a time, review before submitting, then
 * the result with explanations. Answers are only ever graded on the
 * server; the correct answers arrive in the grading response, after
 * submission.
 */
export function StudyQuizRunner({
  contentId,
  revision,
  questions,
}: {
  contentId: string
  revision: number
  questions: RunnerQuestion[]
}) {
  const [index, setIndex] = React.useState(0)
  const [answers, setAnswers] = React.useState<Record<number, number>>({})
  const [reviewing, setReviewing] = React.useState(false)
  const [result, setResult] = React.useState<{
    score: number
    total: number
    feedback: QuizFeedbackItem[]
  } | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState(false)

  const answered = Object.keys(answers).length
  const question = questions[index]

  async function submit() {
    if (answered !== questions.length) {
      setError('Answer every question before submitting.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const res = await fetch('/api/app/study/attempts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contentId,
          revision,
          answers: questions.map((_, i) => answers[i]),
          clientAttemptId: crypto.randomUUID(),
        }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) throw new Error(data?.error ?? 'Could not save your score.')
      setResult({ score: data.score, total: data.total, feedback: data.feedback ?? [] })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save your score.')
    } finally {
      setBusy(false)
    }
  }

  function reset() {
    setAnswers({})
    setIndex(0)
    setReviewing(false)
    setResult(null)
    setError(null)
  }

  if (result) {
    return (
      <div>
        <p className="text-lg font-semibold">
          Score: {result.score} / {result.total} ({result.total ? Math.round((result.score / result.total) * 100) : 0}%)
        </p>
        <p className="mt-1 text-sm text-slate-500">Your score is saved in your progress.</p>
        <ol className="mt-4 space-y-3">
          {questions.map((q, i) => {
            const fb = result.feedback[i]
            const correct = fb ? answers[i] === fb.answerIndex : false
            return (
              <li key={i} className={`rounded-lg p-4 ring-1 ${correct ? 'bg-emerald-50 ring-emerald-200' : 'bg-red-50 ring-red-200'}`}>
                <p className="font-medium">
                  Question {i + 1} · {correct ? 'Correct' : 'Not quite'}
                </p>
                <MathText text={q.text} className="mt-1 block" />
                <p className="mt-2 text-sm">
                  Your answer · <MathText text={q.options[answers[i]] ?? ''} />
                </p>
                {fb && (
                  <>
                    <p className="mt-1 text-sm">
                      Correct answer · <MathText text={q.options[fb.answerIndex] ?? ''} />
                    </p>
                    {fb.explanation && <MathText text={fb.explanation} className="mt-1 block text-sm text-slate-600" />}
                  </>
                )}
              </li>
            )
          })}
        </ol>
        <button type="button" onClick={reset} className="mt-4 rounded-md bg-white px-4 py-2 text-sm ring-1 ring-slate-300">
          Try again
        </button>
      </div>
    )
  }

  if (reviewing) {
    return (
      <div>
        <h3 className="font-semibold">Review answers</h3>
        <ol className="mt-3 space-y-2">
          {questions.map((q, i) => (
            <li key={i} className="rounded-lg bg-white p-3 ring-1 ring-slate-200">
              <MathText text={q.text} className="block text-sm" />
              <p className="mt-1 text-sm text-slate-600">
                {answers[i] !== undefined ? <MathText text={q.options[answers[i]]} /> : 'Not answered'}
              </p>
              <button type="button" onClick={() => { setIndex(i); setReviewing(false) }} className="mt-1 text-sm text-indigo-600 underline">
                Change
              </button>
            </li>
          ))}
        </ol>
        {error && (
          <p className="mt-3 text-sm text-red-600" role="alert">
            {error}
          </p>
        )}
        <div className="mt-4 flex gap-3">
          <button type="button" onClick={() => setReviewing(false)} className="rounded-md bg-white px-4 py-2 text-sm ring-1 ring-slate-300">
            Back to questions
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void submit()}
            className="rounded-md bg-indigo-600 px-4 py-2 text-sm text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {busy ? 'Submitting…' : 'Submit answers'}
          </button>
        </div>
      </div>
    )
  }

  return (
    <div>
      <p className="text-sm text-slate-500">
        Question {index + 1} of {questions.length} · {answered} of {questions.length} answered
      </p>
      <div className="mt-3 rounded-lg bg-white p-4 ring-1 ring-slate-200">
        <MathText text={question.text} />
        {question.pages && question.pages.length > 0 && (
          <p className="mt-1 text-xs text-slate-500">Source pages: {question.pages.join(', ')}</p>
        )}
        <div className="mt-3 space-y-2" role="radiogroup" aria-label={`Question ${index + 1} options`}>
          {question.options.map((option, oi) => (
            <label key={oi} className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 ring-1 ring-slate-200 hover:bg-slate-50">
              <input
                type="radio"
                name={`q-${index}`}
                checked={answers[index] === oi}
                onChange={() => setAnswers((a) => ({ ...a, [index]: oi }))}
              />
              <span className="font-medium text-slate-500">{String.fromCharCode(65 + oi)}</span>
              <MathText text={option} />
            </label>
          ))}
        </div>
      </div>
      <div className="mt-4 flex gap-3">
        <button
          type="button"
          disabled={index === 0}
          onClick={() => setIndex((i) => Math.max(0, i - 1))}
          className="rounded-md bg-white px-4 py-2 text-sm ring-1 ring-slate-300 disabled:opacity-50"
        >
          Previous question
        </button>
        {index < questions.length - 1 ? (
          <button type="button" onClick={() => setIndex((i) => i + 1)} className="rounded-md bg-white px-4 py-2 text-sm ring-1 ring-slate-300">
            Next question
          </button>
        ) : (
          <button type="button" onClick={() => setReviewing(true)} className="rounded-md bg-indigo-600 px-4 py-2 text-sm text-white hover:bg-indigo-700">
            Review answers
          </button>
        )}
      </div>
    </div>
  )
}
