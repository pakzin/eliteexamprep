import type { Metadata } from 'next'
import { Suspense } from 'react'
import { AcceptInviteForm } from '@/components/AcceptInviteForm'

export const metadata: Metadata = {
  title: 'Accept invite',
  description: 'Accept your invite to Elite Exam Prep and set a password.',
}

export const dynamic = 'force-dynamic'


export default function AcceptInvitePage() {
  return (
    <main className="mx-auto max-w-md px-4 py-16">
      <h1 className="text-2xl font-bold">Accept your invite</h1>
      <div className="mt-4 rounded-lg bg-card p-5 ring-1 ring-border">
        <Suspense>
          <AcceptInviteForm />
        </Suspense>
      </div>
    </main>
  )
}
