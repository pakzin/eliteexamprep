import type { Metadata } from 'next'
import Link from 'next/link'
import { ShieldAlert } from 'lucide-react'

import { buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export const metadata: Metadata = {
  title: 'Access denied',
  description: 'Your account role does not allow this page.',
}

// NOTE: no Button asChild here — see not-found.tsx. The forbidden
// template is rendered like the not-found template, and Radix Slot
// throws during that render. A plain Link with button classes is safe.
export default function Forbidden() {
  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center px-6 py-12 text-center" role="alert">
      <ShieldAlert className="text-destructive size-8" aria-hidden="true" />
      <h1 className="mt-4 text-xl font-bold">You do not have access to this page</h1>
      <p className="text-muted-foreground mt-1 max-w-sm text-sm">
        Your account role does not allow this page. If you think this is a mistake, contact your teacher or
        administrator.
      </p>
      <Link href="/" className={cn(buttonVariants(), 'mt-4')}>
        Go to the home page
      </Link>
    </div>
  )
}
