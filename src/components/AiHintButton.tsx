'use client'

import React from 'react'
import { MathBlock } from '@/components/MathText'
import { Button } from '@/components/ui/button'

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
        <Button type="button" variant="outline" onClick={ask} loading={loading}>
          {type === 'hint' ? 'AI hint' : 'Explain my mistake'}
        </Button>
      )}
      {error && (
        <p className="text-destructive mt-2 text-sm" role="alert">
          {error}
        </p>
      )}
      {hint && (
        <div className="bg-card mt-2 rounded-xl border p-3" aria-live="polite">
          <p className="text-sm font-medium">AI hint</p>
          <MathBlock text={hint} className="mt-1 text-sm leading-relaxed" />
        </div>
      )}
    </div>
  )
}
