'use client'

import { useRouter, useSearchParams } from 'next/navigation'
import React from 'react'

export function AcceptInviteForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const token = searchParams.get('token') ?? ''
  const email = searchParams.get('email') ?? ''
  const [name, setName] = React.useState('')
  const [password, setPassword] = React.useState('')
  const [error, setError] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setBusy(true)
    try {
      const res = await fetch('/api/app/invites/accept', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, email, name, password }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setError(data.error ?? 'Could not accept this invite.')
        return
      }
      router.push('/login?next=/app')
    } catch {
      setError('Could not reach the server.')
    } finally {
      setBusy(false)
    }
  }

  if (!token || !email) {
    return <p className="text-sm text-red-600">This invite link is incomplete. Use the full link from your invitation email.</p>
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <p className="text-sm text-slate-600">Accepting the invite for <strong>{email}</strong>. Set your name and password to continue.</p>
      <div>
        <label htmlFor="name" className="block text-sm font-medium">Full name</label>
        <input id="name" required value={name} onChange={(e) => setName(e.target.value)} className="mt-1 w-full rounded-md bg-white px-3 py-2 ring-1 ring-slate-300" />
      </div>
      <div>
        <label htmlFor="password" className="block text-sm font-medium">Password (at least 8 characters)</label>
        <input id="password" type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} className="mt-1 w-full rounded-md bg-white px-3 py-2 ring-1 ring-slate-300" />
      </div>
      {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
      <button type="submit" disabled={busy} className="rounded-md bg-indigo-600 px-4 py-2 text-white hover:bg-indigo-700 disabled:opacity-50">
        {busy ? 'Accepting…' : 'Accept invite and set password'}
      </button>
    </form>
  )
}
