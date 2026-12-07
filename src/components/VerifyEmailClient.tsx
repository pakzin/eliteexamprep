'use client'

import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import React from 'react'

export function VerifyEmailClient() {
  const searchParams = useSearchParams()
  const token = searchParams.get('token') ?? ''
  const [state, setState] = React.useState<'idle' | 'done' | 'error'>('idle')

  React.useEffect(() => {
    if (!token) {
      setState('error')
      return
    }
    fetch(`/api/users/verify/${token}`, { method: 'POST' })
      .then((res) => setState(res.ok ? 'done' : 'error'))
      .catch(() => setState('error'))
  }, [token])

  if (state === 'done') {
    return (
      <p className="text-sm">
        Your email is verified. <Link href="/login" className="text-indigo-600 underline">Sign in</Link>
      </p>
    )
  }
  if (state === 'error') {
    return <p className="text-sm text-red-600">That verification link is invalid or has expired. Ask your organization to resend your invite.</p>
  }
  return <p className="text-sm text-slate-500">Verifying…</p>
}
