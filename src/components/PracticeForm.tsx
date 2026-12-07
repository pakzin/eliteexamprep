'use client'

import React from 'react'
import { AiHintButton } from '@/components/AiHintButton'
import { MathBlock, MathText } from '@/components/MathText'

export interface PublicQuestion {
  id: string
  slug: string
  text: string
  answerType: 'numeric' | 'mcq' | 'algebraic'
  options: { optionId: string; label: string }[]
  hints: { hint: string }[]
  marks: number
  difficulty: string
}

export function PracticeForm({ question, aiEnabled = false }: { question: PublicQuestion; aiEnabled?: boolean }) {
  const [response, setResponse] = React.useState('')
  const [hintsShown, setHintsShown] = React.useState(0)
  const [submitting, setSubmitting] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [result, setResult] = React.useState<{
    isCorrect: boolean
    correctAnswer: string
    workedSolution: string | null
  } | null>(null)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setSubmitting(true)
    try {
      const res = await fetch('/api/app/practice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          questionId: question.id,
          response,
          clientAttemptId: crypto.randomUUID(),
          source: 'practice',
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error ?? 'Could not mark that answer.')
        return
      }
      setResult(data)
    } catch {
      setError('Could not reach the server. Try again.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div>
      <MathBlock text={question.text} className="text-lg leading-relaxed" />
      <p className="mt-2 text-sm text-slate-500">{question.marks} mark{question.marks === 1 ? '' : 's'} · {question.difficulty}</p>

      {question.hints.length > 0 && (
        <div className="mt-6 rounded-lg bg-amber-50 p-4 ring-1 ring-amber-200">
          <p className="text-sm font-medium text-amber-800">Hints</p>
          {question.hints.slice(0, hintsShown).map((h, i) => (
            <MathBlock key={i} text={h.hint} className="mt-2 text-sm" />
          ))}
          {hintsShown < question.hints.length && (
            <button
              type="button"
              onClick={() => setHintsShown((n) => n + 1)}
              className="mt-3 min-h-[44px] rounded-md bg-white px-3 py-1.5 text-sm ring-1 ring-amber-300 hover:bg-amber-100"
            >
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

      {!result && (
        <form onSubmit={submit} className="mt-6 space-y-4">
          {question.answerType === 'mcq' ? (
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">Choose one option</legend>
              {question.options.map((opt) => (
                <label key={opt.optionId} className="flex items-center gap-3 rounded-md bg-white px-3 py-2 ring-1 ring-slate-200 hover:ring-indigo-300">
                  <input type="radio" name="option" value={opt.optionId} checked={response === opt.optionId} onChange={() => setResponse(opt.optionId)} required />
                  <span className="font-medium">{opt.optionId}.</span>
                  <MathText text={opt.label} />
                </label>
              ))}
            </fieldset>
          ) : (
            <div>
              <label htmlFor="answer" className="block text-sm font-medium">
                Your answer {question.answerType === 'algebraic' ? '(algebraic expression, e.g. 2*(x+1))' : ''}
              </label>
              <input
                id="answer"
                value={response}
                onChange={(e) => setResponse(e.target.value)}
                required
                autoComplete="off"
                className="mt-1 w-full max-w-md rounded-md bg-white px-3 py-2 ring-1 ring-slate-300 focus:ring-2 focus:ring-indigo-500"
                placeholder={question.answerType === 'numeric' ? 'e.g. 3.14' : 'e.g. 2*x + 2'}
              />
            </div>
          )}
          {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
          <button type="submit" disabled={submitting} className="rounded-md bg-indigo-600 px-4 py-2 text-white hover:bg-indigo-700 disabled:opacity-50">
            {submitting ? 'Marking…' : 'Submit answer'}
          </button>
        </form>
      )}

      {result && (
        <div className={`mt-6 rounded-lg p-4 ring-1 ${result.isCorrect ? 'bg-emerald-50 ring-emerald-200' : 'bg-red-50 ring-red-200'}`}>
          <p className="font-semibold">{result.isCorrect ? 'Correct — well done.' : 'Not quite. Have another look at the worked solution.'}</p>
          <p className="mt-2 text-sm">Correct answer: <MathText text={result.correctAnswer} /></p>
          {result.workedSolution && (
            <div className="mt-3">
              <p className="text-sm font-medium">Worked solution</p>
              <MathBlock text={result.workedSolution} className="mt-1 text-sm leading-relaxed" />
            </div>
          )}
          {!result.isCorrect && aiEnabled && (
            <div className="mt-4">
              <AiHintButton questionId={question.id} studentAnswer={response} type="explainMistake" />
            </div>
          )}
          <button type="button" onClick={() => { setResult(null); setResponse('') }} className="mt-4 min-h-[44px] rounded-md bg-white px-3 py-1.5 text-sm ring-1 ring-slate-300">
            Try again
          </button>
        </div>
      )}
    </div>
  )
}
