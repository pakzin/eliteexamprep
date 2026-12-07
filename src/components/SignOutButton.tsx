'use client'

import { useRouter } from 'next/navigation'
import React from 'react'

export function SignOutButton({ className }: { className?: string }) {
  const router = useRouter()
  return (
    <button
      type="button"
      className={className ?? 'text-xs text-slate-300 underline'}
      onClick={async () => {
        await fetch('/api/users/logout', { method: 'POST' }).catch(() => undefined)
        router.push('/login')
        router.refresh()
      }}
    >
      Sign out
    </button>
  )
}
