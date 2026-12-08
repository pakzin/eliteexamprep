'use client'

import React from 'react'
import { Check } from 'lucide-react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'

/** Mark a lecture / notes item complete. Posts to the server route; the server enforces publication + grant access. */
export function StudyCompleteButton({
  contentId,
  revision,
  initialCompleted,
}: {
  contentId: string
  revision: number
  initialCompleted: boolean
}) {
  const [completed, setCompleted] = React.useState(initialCompleted)
  const [busy, setBusy] = React.useState(false)

  async function markComplete() {
    setBusy(true)
    try {
      const res = await fetch('/api/app/study/complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contentId, revision }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) throw new Error(data?.error ?? 'Could not mark complete.')
      setCompleted(true)
      toast.success('Marked complete.')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not mark complete.')
    } finally {
      setBusy(false)
    }
  }

  if (completed) {
    return (
      <p className="flex items-center gap-1.5 text-sm font-medium text-emerald-700 dark:text-emerald-400">
        <Check className="size-4" aria-hidden="true" /> Completed
      </p>
    )
  }
  return (
    <Button type="button" loading={busy} onClick={() => void markComplete()}>
      Mark complete
    </Button>
  )
}
