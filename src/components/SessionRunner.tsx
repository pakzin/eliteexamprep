'use client'

import React from 'react'
import Link from 'next/link'
import { MathBlock, MathText } from '@/components/MathText'
import { MathInput } from '@/components/MathInput'
import { AiHintButton } from '@/components/AiHintButton'

export interface RunnerPart {
  label: string
  text?: string | null
  answerType: 'numeric' | 'mcq' | 'algebraic'
  options: { optionId: string; label: string }[]
  hints: { hint: string }[]
  marks: number
}

export interface RunnerQuestion {
  id: string
  slug: string
  text: string
  answerType: 'numeric' | 'mcq' | 'algebraic'
  options: { optionId: string; label: string }[]
  hints: { hint: string }[]
  marks: number
  difficulty: string
  parts: RunnerPart[]
}

interface Feedback {
  isCorrect: boolean
  marksAwarded: number
  maxMarks: number
  correctAnswer?: string
  correctAnswers?: string[]
  workedSolution?: string | null
  perPart?: { isCorrect: boolean; marksAwarded: number; maxMarks: number; correctAnswer: string; workedSolution?: string | null; invalid?: string | null }[]
  done?: boolean
  score?: number
  maxScore?: number
}

function formatSeconds(total: number): string {
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

export function SessionRunner({
  sessionId,
  mode,
  initialIndex,
  initialRemainingSeconds,
  timeLimitSeconds,
  questions,
  summaryHref,
  aiEnabled,
}: {
  sessionId: string
  mode: string
  initialIndex: number
  initialRemainingSeconds: number | null
  timeLimitSeconds: number | null
  questions: RunnerQuestion[]
  summaryHref: string
  aiEnabled: boolean
}) {
  const [index, setIndex] = React.useState(initialIndex)
  const [response, setResponse] = React.useState('')
  const [partResponses, setPartResponses] = React.useState<string[]>([])
  const [hintsShown, setHintsShown] = React.useState(0)
  const [submitting, setSubmitting] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [feedback, setFeedback] = React.useState<Feedback | null>(null)
  const [expired, setExpired] = React.useState(false)
  const [timeLeft, setTimeLeft] = React.useState<number | null>(initialRemainingSeconds)
  const expireCalled = React.useRef(false)

  const question = questions[index]
  const total = questions.length
  const finished = !question || index >= total
  const hasParts = !!question && question.parts.length > 0

  React.useEffect(() => {
    if (mode !== 'timed' || timeLeft === null || finished || feedback) return
    if (timeLeft <= 0) {
      if (!expireCalled.current) {
        expireCalled.current = true
        fetch('/api/app/sessions/expire', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionId }),
        }).finally(() => setExpired(true))
      }
      return
    }
    const t = setTimeout(() => setTimeLeft((v) => (v === null ? v : v - 1)), 1000)
    return () => clearTimeout(t)
  }, [mode, timeLeft, finished, feedback, sessionId])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!question) return
    setError(null)
    setSubmitting(true)
    try {
      const res = await fetch('/api/app/sessions/answer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId,
          questionId: question.id,
          ...(hasParts ? { responses: partResponses } : { response }),
          clientAttemptId: crypto.randomUUID(),
          index,
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error ?? 'Could not mark that answer.')
        return
      }
      if (data.expired) {
        setExpired(true)
        return
      }
      setFeedback(data)
    } catch {
      setError('Could not reach the server. Try again.')
    } finally {
      setSubmitting(false)
    }
  }

  function next() {
    setIndex((i) => i + 1)
    setResponse('')
    setPartResponses([])
    setHintsShown(0)
    setFeedback(null)
    setError(null)
  }

  if (expired) {
    return (
      <div className="rounded-lg bg-white p-5 ring-1 ring-slate-200">
        <h2 className="text-lg font-semibold">Time is up</h2>
        <p className="mt-2 text-sm text-slate-600">
          Your timed session has ended. Questions you did not answer were marked unanswered.
        </p>
        <Link href={summaryHref} className="mt-4 inline-block rounded-md bg-indigo-600 px-4 py-2 text-white">
          See your summary
        </Link>
      </div>
    )
  }

  if (finished) {
    return (
      <div className="rounded-lg bg-white p-5 ring-1 ring-slate-200">
        <h2 className="text-lg font-semibold">Session complete</h2>
        <p className="mt-2 text-sm text-slate-600">You answered all {total} questions.</p>
        <Link href={summaryHref} className="mt-4 inline-block rounded-md bg-indigo-600 px-4 py-2 text-white">
          See your summary
        </Link>
      </div>
    )
  }

  const pct = Math.round((index / total) * 100)

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium">
          Question {index + 1} of {total}
          {mode === 'timed' && timeLeft !== null && (
            <span className="ml-3 rounded-md bg-slate-900 px-2 py-1 text-white" aria-label="Time remaining">
              {formatSeconds(timeLeft)} left
            </span>
          )}
        </p>
        <p className="text-sm text-slate-500">{mode === 'timed' ? 'Timed' : mode === 'review' ? 'Review' : 'Practice'}</p>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200" role="progressbar" aria-valuenow={index} aria-valuemin={0} aria-valuemax={total} aria-label="Session progress">
        <div className="h-full bg-indigo-600" style={{ width: `${pct}%` }} />
      </div>

      <div className="mt-4 rounded-lg bg-white p-5 ring-1 ring-slate-200">
        <MathBlock text={question.text} className="text-lg leading-relaxed" />
        <p className="mt-2 text-sm text-slate-500">
          {question.marks} mark{question.marks === 1 ? '' : 's'} · {question.difficulty}
          {timeLimitSeconds ? '' : ''}
        </p>

        {mode !== 'timed' && question.hints.length > 0 && !feedback && (
          <div className="mt-6 rounded-lg bg-amber-50 p-4 ring-1 ring-amber-200">
            <p className="text-sm font-medium text-amber-800">Hints</p>
            {question.hints.slice(0, hintsShown).map((h, i) => (
              <MathBlock key={i} text={h.hint} className="mt-2 text-sm" />
            ))}
            {hintsShown < question.hints.length && (
              <button type="button" onClick={() => setHintsShown((n) => n + 1)} className="mt-3 min-h-[44px] rounded-md bg-white px-3 py-1.5 text-sm ring-1 ring-amber-300 hover:bg-amber-100">
                Reveal hint {hintsShown + 1} of {question.hints.length}
              </button>
            )}
            {hintsShown >= question.hints.length &&
              (aiEnabled ? (
                <div className="mt-3">
                  <AiHintButton questionId={question.id} studentAnswer={response} type="hint" />
                </div>
              ) : (
                <p className="mt-3 text-sm text-slate-500">AI hints are not part of this preview.</p>
              ))}
          </div>
        )}

        {!feedback && (
          <form onSubmit={submit} className="mt-6 space-y-6">
            {hasParts ? (
              question.parts.map((part, pi) => (
                <fieldset key={part.label} className="rounded-md bg-slate-50 p-4 ring-1 ring-slate-200">
                  <legend className="px-1 text-sm font-semibold">
                    ({part.label}) {part.marks} mark{part.marks === 1 ? '' : 's'}
                  </legend>
                  {part.text && <MathBlock text={part.text} className="mb-3 text-sm leading-relaxed" />}
                  {part.answerType === 'mcq' ? (
                    <div className="space-y-2">
                      {part.options.map((opt) => (
                        <label key={opt.optionId} className="flex min-h-[44px] items-center gap-3 rounded-md bg-white px-3 py-2 ring-1 ring-slate-200 hover:ring-indigo-300">
                          <input
                            type="radio"
                            name={`part-${pi}`}
                            value={opt.optionId}
                            checked={partResponses[pi] === opt.optionId}
                            onChange={() =>
                              setPartResponses((prev) => {
                                const next = [...prev]
                                next[pi] = opt.optionId
                                return next
                              })
                            }
                            required
                          />
                          <span className="font-medium">{opt.optionId}.</span>
                          <MathText text={opt.label} />
                        </label>
                      ))}
                    </div>
                  ) : (
                    <MathInput
                      id={`part-answer-${pi}`}
                      label={`Your answer for part (${part.label})`}
                      value={partResponses[pi] ?? ''}
                      onChange={(v) =>
                        setPartResponses((prev) => {
                          const next = [...prev]
                          next[pi] = v
                          return next
                        })
                      }
                      placeholder={part.answerType === 'numeric' ? 'e.g. 3.14' : 'e.g. 2*x + 2'}
                    />
                  )}
                  {mode !== 'timed' && part.hints.length > 0 && (
                    <p className="mt-2 text-sm text-slate-500">Hint: <MathText text={part.hints[0].hint} /></p>
                  )}
                </fieldset>
              ))
            ) : question.answerType === 'mcq' ? (
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium">Choose one option</legend>
                {question.options.map((opt) => (
                  <label key={opt.optionId} className="flex min-h-[44px] items-center gap-3 rounded-md bg-white px-3 py-2 ring-1 ring-slate-200 hover:ring-indigo-300">
                    <input type="radio" name="option" value={opt.optionId} checked={response === opt.optionId} onChange={() => setResponse(opt.optionId)} required />
                    <span className="font-medium">{opt.optionId}.</span>
                    <MathText text={opt.label} />
                  </label>
                ))}
              </fieldset>
            ) : (
              <MathInput
                id="session-answer"
                label={question.answerType === 'algebraic' ? 'Your answer (algebraic expression, e.g. 2*(x+1))' : 'Your answer'}
                value={response}
                onChange={setResponse}
                placeholder={question.answerType === 'numeric' ? 'e.g. 3.14' : 'e.g. 2*x + 2'}
              />
            )}
            {error && (
              <p className="text-sm text-red-600" role="alert">
                {error}
              </p>
            )}
            <button type="submit" disabled={submitting} className="min-h-[44px] rounded-md bg-indigo-600 px-4 py-2 text-white hover:bg-indigo-700 disabled:opacity-50">
              {submitting ? 'Marking…' : 'Submit answer'}
            </button>
          </form>
        )}

        {feedback && (
          <div aria-live="polite" className={`mt-6 rounded-lg p-4 ring-1 ${feedback.isCorrect ? 'bg-emerald-50 ring-emerald-200' : 'bg-red-50 ring-red-200'}`}>
            <p className="font-semibold">
              {feedback.isCorrect ? 'Correct — well done.' : 'Not quite.'} {feedback.marksAwarded} of {feedback.maxMarks} mark{feedback.maxMarks === 1 ? '' : 's'}.
            </p>
            {feedback.perPart ? (
              <ul className="mt-3 space-y-3">
                {feedback.perPart.map((p, i) => (
                  <li key={i} className="text-sm">
                    <span className="font-medium">
                      Part ({question.parts[i]?.label}) — {p.isCorrect ? 'correct' : 'incorrect'} ({p.marksAwarded}/{p.maxMarks})
                    </span>
                    <br />
                    Correct answer: <MathText text={p.correctAnswer} />
                    {p.workedSolution && (
                      <div className="mt-1">
                        <MathBlock text={p.workedSolution} className="text-sm leading-relaxed" />
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <>
                <p className="mt-2 text-sm">
                  Correct answer: <MathText text={feedback.correctAnswer ?? ''} />
                </p>
                {feedback.workedSolution && (
                  <div className="mt-3">
                    <p className="text-sm font-medium">Worked solution</p>
                    <MathBlock text={feedback.workedSolution} className="mt-1 text-sm leading-relaxed" />
                  </div>
                )}
              </>
            )}
            {!feedback.isCorrect && aiEnabled && (
              <div className="mt-4">
                <AiHintButton questionId={question.id} studentAnswer={hasParts ? (partResponses.join('; ') || response) : response} type="explainMistake" />
              </div>
            )}
            {index + 1 < total ? (
              <button type="button" onClick={next} className="mt-4 min-h-[44px] rounded-md bg-indigo-600 px-4 py-2 text-white hover:bg-indigo-700">
                Next question
              </button>
            ) : (
              <Link href={summaryHref} className="mt-4 inline-block min-h-[44px] rounded-md bg-indigo-600 px-4 py-2 text-white hover:bg-indigo-700">
                See your summary
              </Link>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
