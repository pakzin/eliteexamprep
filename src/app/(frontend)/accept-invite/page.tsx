import { Suspense } from 'react'
import { AcceptInviteForm } from '@/components/AcceptInviteForm'

export const dynamic = 'force-dynamic'


export default function AcceptInvitePage() {
  return (
    <main className="mx-auto max-w-md px-4 py-16">
      <h1 className="text-2xl font-bold">Accept your invite</h1>
      <div className="mt-4 rounded-lg bg-white p-5 ring-1 ring-slate-200">
        <Suspense>
          <AcceptInviteForm />
        </Suspense>
      </div>
    </main>
  )
}
