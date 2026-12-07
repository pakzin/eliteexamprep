'use client'

import React from 'react'

export function ForgotPasswordForm() {
  const [email, setEmail] = React.useState('')
  const [done, setDone] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault()
        setError(null)
        const res = await fetch('/api/app/forgot-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email }),
        })
        if (!res.ok) setError('Could not send a reset email. Check the address and try again.')
        else setDone(true)
      }}
    >
      {done ? (
        <p className="text-sm text-emerald-700">If an account exists for that email, a reset link is on its way (via Brevo).</p>
      ) : (
        <>
          <div>
            <label htmlFor="email" className="block text-sm font-medium">Email</label>
            <input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="mt-1 w-full rounded-md bg-white px-3 py-2 ring-1 ring-slate-300" />
          </div>
          {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
          <button type="submit" className="rounded-md bg-indigo-600 px-4 py-2 text-white">Send reset link</button>
        </>
      )}
    </form>
  )
}
