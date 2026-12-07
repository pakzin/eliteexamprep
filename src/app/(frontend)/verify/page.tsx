import { Suspense } from 'react'
import { VerifyEmailClient } from '@/components/VerifyEmailClient'

export default function VerifyPage() {
  return (
    <main className="mx-auto max-w-md px-4 py-16">
      <h1 className="text-2xl font-bold">Verify your email</h1>
      <div className="mt-4 rounded-lg bg-white p-5 ring-1 ring-slate-200">
        <Suspense>
          <VerifyEmailClient />
        </Suspense>
      </div>
    </main>
  )
}
