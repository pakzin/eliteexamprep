'use client'

import { useRouter, useSearchParams } from 'next/navigation'
import React from 'react'

export function ResetPasswordClient() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const token = searchParams.get('token') ?? ''
  const [password, setPassword] = React.useState('')
  const [error, setError] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState(false)

  if (!token) return <p className="text-sm text-red-600">This reset link is incomplete. Use the full link from your reset email.</p>

  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault()
        setError(null)
        setBusy(true)
        const res = await fetch('/api/users/reset-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token, password }),
        })
        if (!res.ok) {
          const data = await res.json().catch(() => ({}))
          setError(data?.errors?.[0]?.message ?? 'Could not reset your password. The link may have expired.')
          setBusy(false)
          return
        }
        router.push('/login')
      }}
    >
      <div>
        <label htmlFor="password" className="block text-sm font-medium">New password (at least 8 characters)</label>
        <input id="password" type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} className="mt-1 w-full rounded-md bg-white px-3 py-2 ring-1 ring-slate-300" />
      </div>
      {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
      <button type="submit" disabled={busy} className="rounded-md bg-indigo-600 px-4 py-2 text-white disabled:opacity-50">
        {busy ? 'Resetting…' : 'Reset password'}
      </button>
    </form>
  )
}
