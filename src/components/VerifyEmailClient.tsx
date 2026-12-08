'use client'

import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import React from 'react'

import { Skeleton } from '@/components/ui/skeleton'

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
      <p className="text-sm" role="status">
        Your email is verified.{' '}
        <Link href="/login" className="text-primary underline">
          Sign in
        </Link>
      </p>
    )
  }
  if (state === 'error') {
    return (
      <p className="text-destructive text-sm" role="alert">
        That verification link is invalid or has expired. Ask your organization to resend your invite.
      </p>
    )
  }
  return (
    <div className="flex flex-col gap-2" role="status" aria-label="Verifying email">
      <Skeleton className="h-4 w-48" />
      <p className="text-muted-foreground text-sm">Verifying…</p>
    </div>
  )
}
