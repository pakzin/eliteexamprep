'use client'

import React from 'react'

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
  const [error, setError] = React.useState<string | null>(null)

  async function markComplete() {
    setBusy(true)
    setError(null)
    try {
      const res = await fetch('/api/app/study/complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contentId, revision }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) throw new Error(data?.error ?? 'Could not mark complete.')
      setCompleted(true)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not mark complete.')
    } finally {
      setBusy(false)
    }
  }

  if (completed) {
    return <p className="text-sm font-medium text-emerald-700">✓ Completed</p>
  }
  return (
    <div>
      <button
        type="button"
        disabled={busy}
        onClick={() => void markComplete()}
        className="rounded-md bg-indigo-600 px-4 py-2 text-sm text-white hover:bg-indigo-700 disabled:opacity-50"
      >
        {busy ? 'Saving…' : 'Mark complete'}
      </button>
      {error && (
        <p className="mt-2 text-sm text-red-600" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
