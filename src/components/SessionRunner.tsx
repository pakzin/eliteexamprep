'use client'

import React from 'react'
import Link from 'next/link'
import { MathBlock, MathText } from '@/components/MathText'
import { MathInput } from '@/components/MathInput'
import { AiHintButton } from '@/components/AiHintButton'
import { QuestionDiagram } from '@/components/QuestionDiagram'
import { ImportanceBadge } from '@/components/ImportanceBadge'
import { Badge } from '@/components/ui/badge'
import type { ImportanceDisplay } from '@/lib/question-importance'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Progress } from '@/components/ui/progress'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { cn } from '@/lib/utils'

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
  images?: { url: string | null; alt: string }[]
  /** Importance marker from publicSessionQuestion; never carries the pastPaper link. */
  importance?: ImportanceDisplay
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
  // Hints revealed for the current question, across the stem hints
  // and the per-part hints; sent with the answer so hint use is
  // logged with the session record.
  const [hintsRevealed, setHintsRevealed] = React.useState(0)
  const [partHintsShown, setPartHintsShown] = React.useState<number[]>([])
  const [submitting, setSubmitting] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [feedback, setFeedback] = React.useState<Feedback | null>(null)
  const [expired, setExpired] = React.useState(false)
  const [timeLeft, setTimeLeft] = React.useState<number | null>(initialRemainingSeconds)
  const expireCalled = React.useRef(false)
  const formRef = React.useRef<HTMLFormElement>(null)
  // Focus targets for keyboard / screen-reader users: the question
  // top when advancing, the feedback panel when marking lands, and
  // the end-state card when the session ends. All are tabIndex -1 so
  // they are focusable programmatically without entering Tab order.
  const questionTopRef = React.useRef<HTMLDivElement>(null)
  const feedbackRef = React.useRef<HTMLDivElement>(null)
  const endRef = React.useRef<HTMLDivElement>(null)
  const firstQuestion = React.useRef(true)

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

  const next = React.useCallback(() => {
    setIndex((i) => i + 1)
    setResponse('')
    setPartResponses([])
    setHintsShown(0)
    setHintsRevealed(0)
    setPartHintsShown([])
    setFeedback(null)
    setError(null)
  }, [])

  // Move focus to the top of the new question when advancing
  // (the Next button unmounts, so focus would otherwise drop to
  // <body>). Skipped on the first question so a fresh page load
  // does not steal focus.
  React.useEffect(() => {
    if (firstQuestion.current) {
      firstQuestion.current = false
      return
    }
    questionTopRef.current?.focus()
  }, [index])

  // When marking feedback appears, move focus to it so keyboard
  // and screen-reader users land on the result (and the Next
  // button) instead of the removed answer form.
  React.useEffect(() => {
    if (feedback) feedbackRef.current?.focus()
  }, [feedback])

  React.useEffect(() => {
    if (expired || finished) endRef.current?.focus()
  }, [expired, finished])

  // Keyboard-only session: keys 1–4 select MCQ options, Enter
  // submits (or moves on after feedback). Typing in a text answer
  // is left alone — Enter there submits the form natively.
  React.useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (!question || finished) return
      const target = e.target as HTMLElement | null
      // Never hijack keys while the user is typing, editing, or
      // using a modified shortcut (e.g. Ctrl+R): inputs of any
      // type, textareas and editable elements are all left alone.
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const typing =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        target?.isContentEditable
      if (typing) return
      if (feedback) {
        if (e.key === 'Enter') {
          e.preventDefault()
          next()
        }
        return
      }
      if (e.key >= '1' && e.key <= '4' && !hasParts && question.answerType === 'mcq') {
        const opt = question.options[Number(e.key) - 1]
        if (opt) setResponse(opt.optionId)
        return
      }
      if (e.key === 'Enter') {
        e.preventDefault()
        formRef.current?.requestSubmit()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [question, finished, feedback, hasParts, next])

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
          hintsUsed: hintsRevealed,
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

  if (expired) {
    return (
      <Card>
        <CardContent>
          <div ref={endRef} tabIndex={-1}>
            <h2 className="text-base font-semibold">Time is up</h2>
          <p className="text-muted-foreground mt-2 text-sm">
            Your timed session has ended. Questions you did not answer were marked unanswered.
          </p>
          <Link href={summaryHref} className={cn(buttonVariants(), 'mt-4')}>
            See your summary
          </Link>
          </div>
        </CardContent>
      </Card>
    )
  }

  if (finished) {
    return (
      <Card>
        <CardContent>
          <div ref={endRef} tabIndex={-1}>
            <h2 className="text-base font-semibold">Session complete</h2>
            <p className="text-muted-foreground mt-2 text-sm">You answered all {total} questions.</p>
            <Link href={summaryHref} className={cn(buttonVariants(), 'mt-4')}>
              See your summary
            </Link>
          </div>
        </CardContent>
      </Card>
    )
  }

  const pct = Math.round((index / total) * 100)

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium tnum">
          Question {index + 1} of {total}
          {mode === 'timed' && timeLeft !== null && (
            <span role="timer" className="bg-primary text-primary-foreground ml-3 rounded-md px-2 py-1" aria-label="Time remaining">
              {formatSeconds(timeLeft)} left
            </span>
          )}
        </p>
        <div className="flex items-center gap-2">
          <Badge variant="secondary">{mode === 'timed' ? 'Timed' : mode === 'review' ? 'Review' : 'Practice'}</Badge>
          <Link href="/app" className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }))}>
            Exit session
          </Link>
        </div>
      </div>
      <Progress value={pct} className="mt-2" aria-label="Session progress" />

      <Card className="mt-4">
        <CardContent>
          <div ref={questionTopRef} tabIndex={-1}>
            <MathBlock text={question.text} className="text-base leading-relaxed" />
          </div>
          <p className="mt-3 flex flex-wrap items-center gap-2">
            <Badge variant="outline">
              {question.marks} mark{question.marks === 1 ? '' : 's'}
            </Badge>
            <Badge variant="outline" className="capitalize">
              {question.difficulty}
            </Badge>
            <ImportanceBadge importance={question.importance} />
          </p>

          <div className="mt-4">
            <QuestionDiagram
              images={(question.images ?? []).map((img) => ({ url: img.url ?? '', alt: img.alt ?? '' }))}
            />
          </div>

          {mode !== 'timed' && question.hints.length > 0 && !feedback && (
            <div className="bg-warning/10 border-warning/30 mt-6 rounded-xl border p-4">
              <p className="text-sm font-medium">Hints</p>
              <div aria-live="polite">
                {question.hints.slice(0, hintsShown).map((h, i) => (
                  <MathBlock key={i} text={h.hint} className="mt-2 text-sm" />
                ))}
              </div>
              {hintsShown < question.hints.length && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="mt-3"
                  onClick={() => {
                    setHintsShown((n) => n + 1)
                    setHintsRevealed((n) => n + 1)
                  }}
                >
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

          {!feedback && (
            <form ref={formRef} onSubmit={submit} className="mt-6 space-y-6">
              {hasParts ? (
                question.parts.map((part, pi) => (
                  <fieldset key={part.label} className="bg-muted/40 rounded-xl border p-4">
                    <legend className="px-1 text-sm font-semibold">
                      ({part.label}) {part.marks} mark{part.marks === 1 ? '' : 's'}
                    </legend>
                    {part.text && <MathBlock text={part.text} className="mb-3 text-sm leading-relaxed" />}
                    {part.answerType === 'mcq' ? (
                      <RadioGroup
                        value={partResponses[pi] ?? ''}
                        onValueChange={(v) =>
                          setPartResponses((prev) => {
                            const nextParts = [...prev]
                            nextParts[pi] = v
                            return nextParts
                          })
                        }
                        className="space-y-2"
                        aria-label={`Options for part ${part.label}`}
                      >
                        {part.options.map((opt) => (
                          <Label
                            key={opt.optionId}
                            htmlFor={`part-${pi}-${opt.optionId}`}
                            className={cn(
                              'flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border bg-card px-3 py-2 text-sm',
                              partResponses[pi] === opt.optionId && 'border-primary bg-primary/5',
                            )}
                          >
                            <RadioGroupItem id={`part-${pi}-${opt.optionId}`} value={opt.optionId} />
                            <span className="font-medium">{opt.optionId}.</span>
                            <MathText text={opt.label} />
                          </Label>
                        ))}
                      </RadioGroup>
                    ) : (
                      <MathInput
                        id={`part-answer-${pi}`}
                        label={`Your answer for part (${part.label})`}
                        value={partResponses[pi] ?? ''}
                        onChange={(v) =>
                          setPartResponses((prev) => {
                            const nextParts = [...prev]
                            nextParts[pi] = v
                            return nextParts
                          })
                        }
                        placeholder={part.answerType === 'numeric' ? 'e.g. 3.14' : 'e.g. 2*x + 2'}
                        helperText={
                          part.answerType === 'numeric'
                            ? 'Give just the number — include a unit only if the question asks for one.'
                            : undefined
                        }
                      />
                    )}
                    {mode !== 'timed' && part.hints.length > 0 && (
                      <div className="mt-3">
                        {(partHintsShown[pi] ?? 0) > 0 && (
                          <div className="space-y-1" aria-live="polite">
                            {part.hints.slice(0, partHintsShown[pi]).map((h, hi) => (
                              <p key={hi} className="text-muted-foreground text-sm">
                                Hint: <MathText text={h.hint} />
                              </p>
                            ))}
                          </div>
                        )}
                        {(partHintsShown[pi] ?? 0) < part.hints.length && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="mt-2"
                            onClick={() => {
                              setPartHintsShown((prev) => {
                                const nextCounts = [...prev]
                                nextCounts[pi] = (nextCounts[pi] ?? 0) + 1
                                return nextCounts
                              })
                              setHintsRevealed((n) => n + 1)
                            }}
                          >
                            Show hint {(partHintsShown[pi] ?? 0) + 1} of {part.hints.length} for part ({part.label})
                          </Button>
                        )}
                      </div>
                    )}
                  </fieldset>
                ))
              ) : question.answerType === 'mcq' ? (
                <fieldset>
                  <legend className="text-sm font-medium">Choose one option (keys 1–4 also work)</legend>
                  <RadioGroup value={response} onValueChange={setResponse} className="mt-2 space-y-2" aria-label="Answer options">
                    {question.options.map((opt, i) => (
                      <Label
                        key={opt.optionId}
                        htmlFor={`option-${opt.optionId}`}
                        className={cn(
                          'flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border bg-card px-3 py-2 text-sm',
                          response === opt.optionId && 'border-primary bg-primary/5',
                        )}
                      >
                        <RadioGroupItem id={`option-${opt.optionId}`} value={opt.optionId} />
                        <span className="text-muted-foreground font-medium tnum">{i + 1}.</span>
                        <MathText text={opt.label} />
                      </Label>
                    ))}
                  </RadioGroup>
                </fieldset>
              ) : (
                <MathInput
                  id="session-answer"
                  label={question.answerType === 'algebraic' ? 'Your answer (algebraic expression, e.g. 2*(x+1))' : 'Your answer'}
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

          {feedback && (
            <div
              ref={feedbackRef}
              tabIndex={-1}
              aria-live="polite"
              className={cn(
                'mt-6 rounded-xl border p-4',
                feedback.isCorrect ? 'border-success/40 bg-success/10' : 'border-destructive/40 bg-destructive/10',
              )}
            >
              <p className="font-semibold">
                {feedback.isCorrect ? 'Correct — well done.' : 'Not quite.'} {feedback.marksAwarded} of {feedback.maxMarks} mark
                {feedback.maxMarks === 1 ? '' : 's'}.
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
                  <AiHintButton questionId={question.id} studentAnswer={hasParts ? partResponses.join('; ') || response : response} type="explainMistake" />
                </div>
              )}
              {index + 1 < total ? (
                <Button type="button" onClick={next} className="mt-4">
                  Next question
                </Button>
              ) : (
                <Link href={summaryHref} className={cn(buttonVariants(), 'mt-4')}>
                  See your summary
                </Link>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
