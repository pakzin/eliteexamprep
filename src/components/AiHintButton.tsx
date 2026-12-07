'use client'

import React from 'react'
import { MathBlock } from '@/components/MathText'

/**
 * AI hint / explain-mistake button. Rendered only when AI is
 * configured (the server passes aiEnabled); with no key the
 * button never appears and the "not part of this preview" note is
 * shown instead (see the pages that render this component).
 */
export function AiHintButton({
  questionId,
  studentAnswer,
  type,
}: {
  questionId: string
  studentAnswer: string
  type: 'hint' | 'explainMistake'
}) {
  const [loading, setLoading] = React.useState(false)
  const [hint, setHint] = React.useState<string | null>(null)
  const [error, setError] = React.useState<string | null>(null)

  async function ask() {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch('/api/app/ai-hint', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ questionId, answer: studentAnswer, type, clientRequestId: crypto.randomUUID() }),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error ?? 'Could not get an AI hint.')
        return
      }
      setHint(data.hint)
    } catch {
      setError('Could not reach the AI service.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div>
      {!hint && (
        <button type="button" onClick={ask} disabled={loading} className="min-h-[44px] rounded-md bg-white px-3 py-2 text-sm ring-1 ring-slate-300 hover:bg-slate-50 disabled:opacity-50">
          {loading ? 'Thinking…' : type === 'hint' ? 'AI hint' : 'Explain my mistake'}
        </button>
      )}
      {error && (
        <p className="mt-2 text-sm text-red-600" role="alert">
          {error}
        </p>
      )}
      {hint && (
        <div className="mt-2 rounded-md bg-white p-3 ring-1 ring-slate-200" aria-live="polite">
          <p className="text-sm font-medium">AI hint</p>
          <MathBlock text={hint} className="mt-1 text-sm leading-relaxed" />
        </div>
      )}
    </div>
  )
}
