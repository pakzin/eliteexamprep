'use client'

import Link from 'next/link'
import React from 'react'
import { CheckCircle2, Circle, ListChecks, X } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { cn } from '@/lib/utils'

export interface OnboardingStep {
  id: string
  title: string
  description: string
  href: string
  actionLabel: string
  done: boolean
}

/**
 * Dismissible setup checklist. Every step's done-state is derived
 * from live data by the server page that renders this component;
 * this component only presents it and remembers dismissal.
 *
 * Dismissal is localStorage-only, keyed by organization id
 * (`eep-onboarding-dismissed:<organizationId>`): it is NOT
 * persisted on the server, so dismissing on one device or browser
 * does not dismiss it elsewhere, and clearing site data brings it
 * back. A dismissed checklist can be shown again from the same
 * browser. When every step is done the checklist hides itself.
 */
export function OnboardingChecklist({
  organizationId,
  steps,
}: {
  organizationId: string
  steps: OnboardingStep[]
}) {
  const storageKey = `eep-onboarding-dismissed:${organizationId}`
  const [dismissed, setDismissed] = React.useState(false)

  React.useEffect(() => {
    try {
      setDismissed(window.localStorage.getItem(storageKey) === '1')
    } catch {
      setDismissed(false)
    }
  }, [storageKey])

  const doneCount = steps.filter((s) => s.done).length
  if (doneCount === steps.length) return null

  if (dismissed) {
    return (
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm">
            Setup checklist dismissed — {doneCount} of {steps.length} steps done.
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              try {
                window.localStorage.removeItem(storageKey)
              } catch {
                // Dismissal is a convenience only; ignore storage failures.
              }
              setDismissed(false)
            }}
          >
            Show setup checklist
          </Button>
        </CardContent>
      </Card>
    )
  }

  return (
    // No role on this Card: aria-label on a plain <div> is ignored by
    // assistive tech, and the "Get set up" heading names the card.
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-3">
        <div className="min-w-0">
          <CardTitle className="flex items-center gap-2">
            <ListChecks className="size-5" aria-hidden="true" />
            Get set up
          </CardTitle>
          <p className="text-muted-foreground mt-1 text-sm">
            {doneCount} of {steps.length} steps done. Work through these to get your students practising.
          </p>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-label="Dismiss setup checklist"
          onClick={() => {
            try {
              window.localStorage.setItem(storageKey, '1')
            } catch {
              // Dismissal is a convenience only; ignore storage failures.
            }
            setDismissed(true)
          }}
        >
          <X className="size-4" aria-hidden="true" />
          Dismiss
        </Button>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <Progress value={steps.length === 0 ? 0 : (doneCount / steps.length) * 100} aria-label={`${doneCount} of ${steps.length} setup steps done`} />
        <ol className="space-y-2">
          {steps.map((step) => (
            <li
              key={step.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3"
            >
              <div className="flex min-w-0 items-start gap-3">
                {step.done ? (
                  <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                ) : (
                  <Circle className="text-muted-foreground mt-0.5 size-5 shrink-0" aria-hidden="true" />
                )}
                <div className="min-w-0">
                  <p className="font-medium">
                    {step.title}{' '}
                    {step.done && (
                      <Badge variant="success" className="ml-1">
                        Done
                      </Badge>
                    )}
                  </p>
                  <p className="text-muted-foreground text-sm">{step.description}</p>
                </div>
              </div>
              <Link
                href={step.href}
                className={cn(buttonVariants({ variant: step.done ? 'outline' : 'default', size: 'sm' }), 'min-h-11')}
              >
                {step.done ? 'View' : step.actionLabel}
              </Link>
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  )
}
