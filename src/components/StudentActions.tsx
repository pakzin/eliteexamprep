'use client'

import React from 'react'

export function StudentRowActions({ studentId, status }: { studentId: string; status: string }) {
  const [busy, setBusy] = React.useState(false)
  const [done, setDone] = React.useState<string | null>(null)
  const [error, setError] = React.useState<string | null>(null)

  async function setStatus(next: 'active' | 'suspended') {
    setBusy(true)
    setError(null)
    const res = await fetch(`/api/app/users/${studentId}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: next }),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) setError(data.error ?? 'Could not update this student.')
    else setDone(next === 'active' ? 'Reactivated.' : 'Suspended.')
    setBusy(false)
  }

  return (
    <span className="inline-flex items-center gap-2">
      {status === 'suspended' ? (
        <button type="button" disabled={busy} onClick={() => void setStatus('active')} className="rounded-md bg-white px-2 py-1 text-xs ring-1 ring-slate-300">Reactivate</button>
      ) : (
        <button type="button" disabled={busy} onClick={() => void setStatus('suspended')} className="rounded-md bg-white px-2 py-1 text-xs ring-1 ring-slate-300">Suspend</button>
      )}
      {done && <span className="text-xs text-emerald-700">{done}</span>}
      {error && <span className="text-xs text-red-600">{error}</span>}
    </span>
  )
}

export function ResendInviteButton({ inviteId }: { inviteId: string }) {
  const [done, setDone] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  return (
    <button
      type="button"
      disabled={busy || done}
      onClick={async () => {
        setBusy(true)
        const res = await fetch('/api/app/invites', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ resendInviteId: inviteId }),
        })
        if (res.ok) setDone(true)
        setBusy(false)
      }}
      className="rounded-md bg-white px-2 py-1 text-xs ring-1 ring-slate-300 disabled:opacity-50"
    >
      {done ? 'Resent' : 'Resend invite'}
    </button>
  )
}
