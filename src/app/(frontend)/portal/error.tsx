'use client'

import Link from 'next/link'
import { TriangleAlert } from 'lucide-react'

import { Button, buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export default function PortalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border px-6 py-12 text-center" role="alert">
      <TriangleAlert className="text-destructive size-8" aria-hidden="true" />
      <h1 className="mt-4 text-xl font-bold">Something went wrong</h1>
      <p className="text-muted-foreground mt-1 max-w-sm text-sm">
        The page could not be loaded. Please try again — nothing was changed.
      </p>
      <div className="mt-4 flex gap-2">
        <Button type="button" onClick={() => reset()}>
          Try again
        </Button>
        <Link href="/portal" className={cn(buttonVariants({ variant: 'outline' }))}>
          Back to Needs attention
        </Link>
      </div>
    </div>
  )
}
