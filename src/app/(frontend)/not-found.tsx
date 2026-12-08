import type { Metadata } from 'next'
import Link from 'next/link'

import { buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export const metadata: Metadata = {
  title: 'Page not found',
  description: 'The page you asked for does not exist on Elite Exam Prep.',
}

// NOTE: no Button asChild here. The not-found template is rendered by
// Next into every page's flight payload, and Radix Slot (used by
// Button asChild) throws during that template render. A plain Link
// with the button classes renders identically and is safe here.
export default function NotFound() {
  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center px-6 py-12 text-center">
      <p className="text-4xl font-bold tnum">404</p>
      <h1 className="mt-2 text-xl font-bold">This page does not exist</h1>
      <p className="text-muted-foreground mt-1 max-w-sm text-sm">
        The link may be out of date, or the page may have moved.
      </p>
      <Link href="/" className={cn(buttonVariants(), 'mt-4')}>
        Go to the home page
      </Link>
    </div>
  )
}
