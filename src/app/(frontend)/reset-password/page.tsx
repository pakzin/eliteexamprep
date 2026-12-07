import { Suspense } from 'react'
import { ResetPasswordClient } from '@/components/ResetPasswordClient'

export default function ResetPasswordPage() {
  return (
    <main className="mx-auto max-w-md px-4 py-16">
      <h1 className="text-2xl font-bold">Reset your password</h1>
      <div className="mt-4 rounded-lg bg-white p-5 ring-1 ring-slate-200">
        <Suspense>
          <ResetPasswordClient />
        </Suspense>
      </div>
    </main>
  )
}
