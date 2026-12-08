import type { Metadata } from 'next'
import { Suspense } from 'react'
import { ResetPasswordClient } from '@/components/ResetPasswordClient'

export const metadata: Metadata = {
  title: 'Reset password',
  description: 'Choose a new password for your Elite Exam Prep account.',
}

export default function ResetPasswordPage() {
  return (
    <main className="mx-auto max-w-md px-4 py-16">
      <h1 className="text-2xl font-bold">Reset your password</h1>
      <div className="mt-4 rounded-lg bg-card p-5 ring-1 ring-border">
        <Suspense>
          <ResetPasswordClient />
        </Suspense>
      </div>
    </main>
  )
}
