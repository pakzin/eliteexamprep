'use client'

import React from 'react'
import { AiHintButton } from '@/components/AiHintButton'
import { MathBlock, MathText } from '@/components/MathText'
import { MathInput } from '@/components/MathInput'
import { QuestionDiagram } from '@/components/QuestionDiagram'
import { normalizeQuestionImages, type QuestionImage } from '@/lib/sessions'
import { ImportanceBadge } from '@/components/ImportanceBadge'
import type { ImportanceDisplay } from '@/lib/question-importance'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { cn } from '@/lib/utils'

export interface PublicQuestion {
  id: string
  slug: string
  text: string
  answerType: 'numeric' | 'mcq' | 'algebraic'
  options: { optionId: string; label: string }[]
  hints: { hint: string }[]
  marks: number
  difficulty: string
  images?: unknown
  importance?: ImportanceDisplay
}

export function PracticeForm({
  question,
  aiEnabled = false,
}: {
  question: PublicQuestion
  aiEnabled?: boolean
}) {
  const images: QuestionImage[] = normalizeQuestionImages(question.images)
  const [response, setResponse] = React.useState('')
  const [hintsShown, setHintsShown] = React.useState(0)
  const [submitting, setSubmitting] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [result, setResult] = React.useState<{
    isCorrect: boolean
    correctAnswer: string
    workedSolution: string | null
  } | null>(null)
  // After "Try again" the result panel (and its button) unmounts, so
  // return focus to the top of the question instead of <body>.
  const topRef = React.useRef<HTMLDivElement>(null)
  const hadResult = React.useRef(false)
  const resultRef = React.useRef<HTMLDivElement>(null)
  React.useEffect(() => {
    if (result === null && hadResult.current) topRef.current?.focus()
    if (result !== null) resultRef.current?.focus()
    hadResult.current = result !== null
  }, [result])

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
    <div ref={topRef} tabIndex={-1}>
      <MathBlock text={question.text} className="text-base leading-relaxed" />
      <p className="mt-3 flex flex-wrap gap-2">
        <Badge variant="outline">
          {question.marks} mark{question.marks === 1 ? '' : 's'}
        </Badge>
        <Badge variant="outline" className="capitalize">
          {question.difficulty}
        </Badge>
        <ImportanceBadge importance={question.importance} />
      </p>

      <div className="mt-4">
        <QuestionDiagram images={images} />
      </div>

      {question.hints.length > 0 && (
        <div className="bg-warning/10 border-warning/30 mt-6 rounded-xl border p-4">
          <p className="text-sm font-medium">Hints</p>
          <div aria-live="polite">
            {question.hints.slice(0, hintsShown).map((h, i) => (
              <MathBlock key={i} text={h.hint} className="mt-2 text-sm" />
            ))}
          </div>
          {hintsShown < question.hints.length && (
            <Button type="button" variant="outline" size="sm" className="mt-3" onClick={() => setHintsShown((n) => n + 1)}>
              Show hint {hintsShown + 1} of {question.hints.length}
            </Button>
          )}
          {hintsShown >= question.hints.length &&
            (aiEnabled ? (
              <div className="mt-3">
                <AiHintButton questionId={question.id} studentAnswer={response} type="hint" />
              </div>
            ) : (
              <p className="text-muted-foreground mt-3 text-sm">AI hints are not part of this preview.</p>
            ))}
        </div>
      )}

      {!result && (
        <form onSubmit={submit} className="mt-6 space-y-4">
          {question.answerType === 'mcq' ? (
            <fieldset>
              <legend className="text-sm font-medium">Choose one option</legend>
              <RadioGroup value={response} onValueChange={setResponse} className="mt-2 space-y-2" aria-label="Answer options">
                {question.options.map((opt) => (
                  <Label
                    key={opt.optionId}
                    htmlFor={`option-${opt.optionId}`}
                    className={cn(
                      'flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border bg-card px-3 py-2 text-sm',
                      response === opt.optionId && 'border-primary bg-primary/5',
                    )}
                  >
                    <RadioGroupItem id={`option-${opt.optionId}`} value={opt.optionId} />
                    <span className="font-medium">{opt.optionId}.</span>
                    <MathText text={opt.label} />
                  </Label>
                ))}
              </RadioGroup>
            </fieldset>
          ) : (
            <MathInput
              id="answer"
              label={`Your answer${question.answerType === 'algebraic' ? ' (algebraic expression, e.g. 2*(x+1))' : ''}`}
              value={response}
              onChange={setResponse}
              placeholder={question.answerType === 'numeric' ? 'e.g. 3.14' : 'e.g. 2*x + 2'}
              helperText={
                question.answerType === 'numeric'
                  ? 'Give just the number — include a unit only if the question asks for one.'
                  : undefined
              }
            />
          )}
          {error && (
            <p className="text-destructive text-sm" role="alert">
              {error}
            </p>
          )}
          <Button type="submit" loading={submitting}>
            Submit answer
          </Button>
        </form>
      )}

      {result && (
        <div
          ref={resultRef}
          tabIndex={-1}
          aria-live="polite"
          className={cn(
            'mt-6 rounded-xl border p-4',
            result.isCorrect ? 'border-success/40 bg-success/10' : 'border-destructive/40 bg-destructive/10',
          )}
        >
          <p className="font-semibold">{result.isCorrect ? 'Correct — well done.' : 'Not quite. Have another look at the worked solution.'}</p>
          <p className="mt-2 text-sm">
            Correct answer: <MathText text={result.correctAnswer} />
          </p>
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
          <Button
            type="button"
            variant="outline"
            className="mt-4"
            onClick={() => {
              setResult(null)
              setResponse('')
            }}
          >
            Try again
          </Button>
        </div>
      )}
    </div>
  )
}
