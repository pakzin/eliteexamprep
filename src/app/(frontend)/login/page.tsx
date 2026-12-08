import type { Metadata } from 'next'
import { Suspense } from 'react'
import { LoginForm } from '@/components/LoginForm'

export const metadata: Metadata = {
  title: 'Sign in',
  description: 'Sign in to Elite Exam Prep with your invited account.',
}

export const dynamic = 'force-dynamic'


export default function LoginPage() {
  return (
    <main className="mx-auto max-w-md px-4 py-16">
      <h1 className="text-2xl font-bold">Sign in</h1>
      <div className="mt-4 rounded-lg bg-card p-5 ring-1 ring-border">
        <Suspense>
          <LoginForm />
        </Suspense>
      </div>
    </main>
  )
}
