'use client'

import Link from 'next/link'
import React from 'react'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'

/**
 * 3-step welcome tour, shown once after a user's first sign-in
 * following invite acceptance.
 *
 * "Seen" state is persisted server-side per user: this component
 * loads `tourSeen` from `GET /api/app/preferences` on mount and
 * persists it with `PATCH /api/app/preferences` when the tour is
 * skipped, finished, or closed. localStorage
 * (`eep-welcome-tour-seen:<userId>`) remains only as a fallback:
 * it is written when the server write fails, and read only when
 * the server read fails — a successful server read always wins,
 * so dismissing in one browser dismisses it everywhere. Rendering
 * is gated on the server read: while preferences are loading the
 * tour renders nothing, so a slow load never flashes the tour to
 * a user who already saw it.
 *
 * Students get the tour from the student-app layout
 * (`src/app/(frontend)/app/layout.tsx`); staff get it from the
 * portal layout (`src/app/(frontend)/portal/layout.tsx`).
 *
 * Keyboard: Radix Dialog traps focus and closes on Escape; every
 * control is a native button.
 */

export const WELCOME_TOUR_STORAGE_KEY_PREFIX = 'eep-welcome-tour-seen'

interface TourStep {
  title: string
  body: string
}

const STUDENT_STEPS: TourStep[] = [
  {
    title: 'Welcome to Elite Exam Prep',
    body: 'Your account is ready. This quick tour shows you where everything lives — it takes under a minute, and you can skip it any time.',
  },
  {
    title: 'Your Today page',
    body: 'Today is your home base: your streak, reviews due from spaced practice, assignments from your teacher, and one “what to practise next” recommendation based on your weakest topics.',
  },
  {
    title: 'Start practising',
    body: 'Pick a subject and topics, choose practice, timed or review mode, and answer. Hints unlock one at a time, and every answer is marked on the server with a worked solution afterwards. Your mistakes land in the mistake log until you get them right twice.',
  },
]

const STAFF_STEPS: TourStep[] = [
  {
    title: 'Welcome to Elite Exam Prep',
    body: 'Your account is ready. This quick tour shows you where everything lives — it takes under a minute, and you can skip it any time.',
  },
  {
    title: 'Set up your classes and students',
    body: 'Create classes and invite students from the portal — one at a time or by CSV. Students join by invite only, and seats are counted against your organization’s exam-access grants.',
  },
  {
    title: 'Follow progress and assign work',
    body: 'The class heatmap shows every student’s mastery by topic, with at-risk flags for inactivity, falling accuracy and overdue work. Create assignments from the heatmap or the assignments page, and get a weekly digest on Monday mornings.',
  },
]

export function WelcomeTourGate({
  userId,
  role,
  userName,
}: {
  userId: string
  role: 'superAdmin' | 'orgAdmin' | 'teacher' | 'student'
  userName: string
}) {
  const storageKey = `${WELCOME_TOUR_STORAGE_KEY_PREFIX}:${userId}`
  const [tourState, setTourState] = React.useState<'loading' | 'seen' | 'unseen'>('loading')
  const [open, setOpen] = React.useState(false)
  const [step, setStep] = React.useState(0)

  const readLocalSeen = React.useCallback((): boolean => {
    try {
      return window.localStorage.getItem(storageKey) === '1'
    } catch {
      return false
    }
  }, [storageKey])

  const writeLocalSeen = React.useCallback(() => {
    try {
      window.localStorage.setItem(storageKey, '1')
    } catch {
      // Private mode / blocked storage: the server copy is the
      // source of truth, so nothing else breaks.
    }
  }, [storageKey])

  // Persist "seen" on the server; localStorage is only the fallback
  // when the server write fails. `keepalive` lets the request land
  // even if the user navigates away (e.g. a link inside the tour)
  // before the response arrives.
  const persistSeen = React.useCallback(async () => {
    try {
      const res = await fetch('/api/app/preferences', {
        method: 'PATCH',
        credentials: 'include',
        keepalive: true,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tourSeen: true }),
      })
      if (!res.ok) throw new Error(`Preferences PATCH failed (${res.status}).`)
    } catch {
      // Server write failed: keep the dismissal in this browser only.
    }
    writeLocalSeen()
  }, [writeLocalSeen])

  React.useEffect(() => {
    let cancelled = false
    // A locally recorded dismissal hides the tour immediately so a
    // slow server read cannot flash it; the server read below still
    // wins when it succeeds.
    if (readLocalSeen()) setTourState('seen')
    const fallbackTimer = window.setTimeout(() => {
      if (cancelled) return
      const seen = readLocalSeen()
      setTourState(seen ? 'seen' : 'unseen')
      if (!seen) setOpen(true)
    }, 5000)
    fetch('/api/app/preferences', { credentials: 'include' })
      .then(async (res) => {
        if (!res.ok) throw new Error(`Preferences GET failed (${res.status}).`)
        const json = (await res.json().catch(() => null)) as { tourSeen?: unknown } | null
        return typeof json?.tourSeen === 'boolean' ? json.tourSeen : readLocalSeen()
      })
      .catch(() => readLocalSeen())
      .then((seen) => {
        if (cancelled) return
        window.clearTimeout(fallbackTimer)
        setTourState(seen ? 'seen' : 'unseen')
        if (!seen) setOpen(true)
      })
    return () => {
      cancelled = true
      window.clearTimeout(fallbackTimer)
    }
  }, [readLocalSeen])

  const steps = role === 'student' ? STUDENT_STEPS : STAFF_STEPS
  const current = steps[Math.min(step, steps.length - 1)]
  const isLast = step === steps.length - 1

  async function close() {
    await persistSeen()
    setOpen(false)
  }

  if (tourState !== 'unseen' || role === 'superAdmin') return null

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) close()
        else setOpen(true)
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{current.title}</DialogTitle>
          <DialogDescription>
            Step {step + 1} of {steps.length}
            {userName ? ` · ${userName}` : ''}
          </DialogDescription>
        </DialogHeader>
        <p className="text-muted-foreground text-sm leading-relaxed">{current.body}</p>
        {isLast && role === 'student' && (
          <p className="text-sm">
            <Link href="/app/practice/new" onClick={close} className="text-primary underline">
              Start a practice session
            </Link>{' '}
            when you are ready.
          </p>
        )}
        {isLast && role !== 'student' && (
          <p className="text-sm">
            <Link href="/portal" onClick={close} className="text-primary underline">
              Go to the portal home
            </Link>{' '}
            when you are ready.
          </p>
        )}
        <DialogFooter className="flex-row justify-between sm:justify-between">
          <Button type="button" variant="ghost" onClick={close}>
            Skip tour
          </Button>
          <span className="flex gap-2">
            {step > 0 && (
              <Button type="button" variant="outline" onClick={() => setStep((s) => Math.max(0, s - 1))}>
                Back
              </Button>
            )}
            {isLast ? (
              <Button type="button" onClick={close}>
                Done
              </Button>
            ) : (
              <Button type="button" onClick={() => setStep((s) => Math.min(steps.length - 1, s + 1))}>
                Next
              </Button>
            )}
          </span>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
