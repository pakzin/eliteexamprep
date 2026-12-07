'use client'

import React from 'react'
import { useRouter } from 'next/navigation'

/** One-tap session starter used by the dashboard recommendation and the session summary. */
export function StartSessionButton({
  subjectId,
  topicIds,
  length = 10,
  mode = 'practice',
  assignmentId,
  label,
  className,
}: {
  subjectId: string
  topicIds: string[]
  length?: number
  mode?: 'practice' | 'timed' | 'review'
  assignmentId?: string
  label: string
  className?: string
}) {
  const router = useRouter()
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  async function start() {
    setBusy(true)
    setError(null)
    try {
      const res = await fetch('/api/app/sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subjectId, topicIds, length: String(length), mode, ...(assignmentId ? { assignmentId } : {}) }),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error ?? 'Could not start a session.')
        return
      }
      router.push(`/app/practice/session/${data.sessionId}`)
    } catch {
      setError('Could not reach the server.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <span>
      <button
        type="button"
        onClick={start}
        disabled={busy}
        className={className ?? 'min-h-[44px] rounded-md bg-indigo-600 px-4 py-2 text-white hover:bg-indigo-700 disabled:opacity-50'}
      >
        {busy ? 'Starting…' : label}
      </button>
      {error && (
        <span className="ml-2 text-sm text-red-600" role="alert">
          {error}
        </span>
      )}
    </span>
  )
}
