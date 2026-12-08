import type { Metadata } from 'next'
import { Suspense } from 'react'
import { VerifyEmailClient } from '@/components/VerifyEmailClient'

export const metadata: Metadata = {
  title: 'Verify email',
  description: 'Verify the email address for your Elite Exam Prep account.',
}

export default function VerifyPage() {
  return (
    <main className="mx-auto max-w-md px-4 py-16">
      <h1 className="text-2xl font-bold">Verify your email</h1>
      <div className="mt-4 rounded-lg bg-card p-5 ring-1 ring-border">
        <Suspense>
          <VerifyEmailClient />
        </Suspense>
      </div>
    </main>
  )
}
