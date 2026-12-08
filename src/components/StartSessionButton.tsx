'use client'

import React from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'

/** One-tap session starter used by the dashboard recommendation and the session summary. */
export function StartSessionButton({
  subjectId,
  topicIds,
  length = 10,
  mode = 'practice',
  assignmentId,
  label,
  className,
  variant = 'default',
  size = 'default',
}: {
  subjectId: string
  topicIds: string[]
  length?: number
  mode?: 'practice' | 'timed' | 'review'
  assignmentId?: string
  label: string
  className?: string
  variant?: 'default' | 'secondary' | 'outline' | 'ghost' | 'destructive' | 'success'
  size?: 'default' | 'sm' | 'lg' | 'icon'
}) {
  const router = useRouter()
  const [busy, setBusy] = React.useState(false)

  async function start() {
    setBusy(true)
    try {
      const res = await fetch('/api/app/sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subjectId, topicIds, length: String(length), mode, ...(assignmentId ? { assignmentId } : {}) }),
      })
      const data = await res.json()
      if (!res.ok) {
        toast.error(data.error ?? 'Could not start a session.')
        return
      }
      router.push(`/app/practice/session/${data.sessionId}`)
    } catch {
      toast.error('Could not reach the server.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Button type="button" onClick={start} loading={busy} variant={variant} size={size} className={className}>
      {label}
    </Button>
  )
}
