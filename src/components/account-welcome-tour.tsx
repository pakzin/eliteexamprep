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
 * "Seen" state is localStorage ONLY, keyed by user id:
 * `eep-welcome-tour-seen:<userId>` = '1'. There is no server field
 * for it (no such field exists on the users collection, and adding
 * schema is out of scope for this stream), so — like the portal
 * onboarding checklist's dismissal — dismissing on one device or
 * browser does not dismiss it elsewhere, and clearing site data
 * brings it back. Skipping, finishing, or closing the tour all
 * mark it seen: it is shown once, never nagged.
 *
 * Students get the tour from the student-app layout
 * (`src/app/(frontend)/app/layout.tsx`). Staff (teacher/orgAdmin)
 * steps are defined here too, but the portal layout does not render
 * this gate yet — wiring it there is a coordinator/shared change
 * (see the Phase 4 report for the snippet).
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
  const [checked, setChecked] = React.useState(false)
  const [open, setOpen] = React.useState(false)
  const [step, setStep] = React.useState(0)

  React.useEffect(() => {
    let seen = false
    try {
      seen = window.localStorage.getItem(storageKey) === '1'
    } catch {
      seen = false
    }
    setChecked(true)
    if (!seen) setOpen(true)
  }, [storageKey])

  const steps = role === 'student' ? STUDENT_STEPS : STAFF_STEPS
  const current = steps[Math.min(step, steps.length - 1)]
  const isLast = step === steps.length - 1

  function markSeen() {
    try {
      window.localStorage.setItem(storageKey, '1')
    } catch {
      // Private mode / blocked storage: the tour may show again
      // next sign-in, but nothing else breaks.
    }
  }

  function close() {
    markSeen()
    setOpen(false)
  }

  if (!checked || role === 'superAdmin') return null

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
