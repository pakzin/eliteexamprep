'use client'

import React from 'react'
import { MathText } from './MathText'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Progress } from '@/components/ui/progress'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { ScoreRing } from '@/components/app/ScoreRing'
import { cn } from '@/lib/utils'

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
  // The graded result replaces the whole question UI; move focus to
  // it (and announce it) instead of leaving focus on a removed button.
  const resultRef = React.useRef<HTMLDivElement>(null)
  React.useEffect(() => {
    if (result) resultRef.current?.focus()
  }, [result])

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
    const pct = result.total ? Math.round((result.score / result.total) * 100) : 0
    return (
      <div ref={resultRef} tabIndex={-1} aria-live="polite">
        <div className="flex items-center gap-6">
          <ScoreRing percentage={pct} label="Quiz score" />
          <div>
            <p className="text-base font-semibold tnum">
              Score: {result.score} / {result.total}
            </p>
            <p className="text-muted-foreground mt-1 text-sm">Your score is saved in your progress.</p>
          </div>
        </div>
        <ol className="mt-4 space-y-3">
          {questions.map((q, i) => {
            const fb = result.feedback[i]
            const correct = fb ? answers[i] === fb.answerIndex : false
            return (
              <li
                key={i}
                className={cn(
                  'rounded-xl border p-4',
                  correct ? 'border-success/40 bg-success/10' : 'border-destructive/40 bg-destructive/10',
                )}
              >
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
                    {fb.explanation && <MathText text={fb.explanation} className="text-muted-foreground mt-1 block text-sm" />}
                  </>
                )}
              </li>
            )
          })}
        </ol>
        <Button type="button" variant="outline" onClick={reset} className="mt-4">
          Try again
        </Button>
      </div>
    )
  }

  if (reviewing) {
    return (
      <div>
        <h3 className="font-semibold">Review answers</h3>
        <ol className="mt-3 space-y-2">
          {questions.map((q, i) => (
            <li key={i} className="bg-card rounded-xl border p-3">
              <MathText text={q.text} className="block text-sm" />
              <p className="text-muted-foreground mt-1 text-sm">
                {answers[i] !== undefined ? <MathText text={q.options[answers[i]]} /> : 'Not answered'}
              </p>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="mt-1 h-auto px-0 underline"
                onClick={() => {
                  setIndex(i)
                  setReviewing(false)
                }}
              >
                Change
              </Button>
            </li>
          ))}
        </ol>
        {error && (
          <p className="text-destructive mt-3 text-sm" role="alert">
            {error}
          </p>
        )}
        <div className="mt-4 flex gap-3">
          <Button type="button" variant="outline" onClick={() => setReviewing(false)}>
            Back to questions
          </Button>
          <Button type="button" loading={busy} onClick={() => void submit()}>
            Submit answers
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div>
      <p className="text-muted-foreground text-sm tnum">
        Question {index + 1} of {questions.length} · {answered} of {questions.length} answered
      </p>
      <Progress value={Math.round((answered / questions.length) * 100)} className="mt-2" aria-label="Quiz progress" />
      <Card className="mt-3">
        <CardContent>
          <MathText text={question.text} />
          {question.pages && question.pages.length > 0 && (
            <p className="text-muted-foreground mt-1 text-xs tnum">Source pages: {question.pages.join(', ')}</p>
          )}
          <RadioGroup
            value={answers[index] !== undefined ? String(answers[index]) : ''}
            onValueChange={(v) => setAnswers((a) => ({ ...a, [index]: Number(v) }))}
            className="mt-3 space-y-2"
            aria-label={`Question ${index + 1} options`}
          >
            {question.options.map((option, oi) => (
              <Label
                key={oi}
                htmlFor={`quiz-q${index}-o${oi}`}
                className={cn(
                  'flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-2 py-1.5 text-sm',
                  answers[index] === oi && 'border-primary bg-primary/5',
                )}
              >
                <RadioGroupItem id={`quiz-q${index}-o${oi}`} value={String(oi)} />
                <span className="text-muted-foreground font-medium">{String.fromCharCode(65 + oi)}</span>
                <MathText text={option} />
              </Label>
            ))}
          </RadioGroup>
        </CardContent>
      </Card>
      <div className="mt-4 flex gap-3">
        <Button type="button" variant="outline" disabled={index === 0} onClick={() => setIndex((i) => Math.max(0, i - 1))}>
          Previous question
        </Button>
        {index < questions.length - 1 ? (
          <Button type="button" variant="outline" onClick={() => setIndex((i) => i + 1)}>
            Next question
          </Button>
        ) : (
          <Button type="button" onClick={() => setReviewing(true)}>
            Review answers
          </Button>
        )}
      </div>
    </div>
  )
}
