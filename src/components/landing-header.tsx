import Link from 'next/link'
import { GraduationCap } from 'lucide-react'

import { ThemeToggle } from '@/components/ThemeToggle'

export function LandingHeader() {
  return (
    <header className="border-b border-border">
      <div className="mx-auto flex w-full max-w-[1200px] items-center justify-between gap-3 px-4 py-3">
        <Link href="/" className="flex items-center gap-2 font-bold" aria-label="Elite Exam Prep home">
          <span className="flex size-8 items-center justify-center rounded-md bg-indigo-600 text-white">
            <GraduationCap className="size-4" aria-hidden="true" />
          </span>
          <span className="text-base">Elite Exam Prep</span>
        </Link>
        <nav className="flex items-center gap-1 sm:gap-3" aria-label="Main">
          <Link
            href="#how-it-works"
            className="rounded-md px-2 py-2 text-sm whitespace-nowrap text-muted-foreground hover:bg-accent hover:text-foreground sm:px-3"
          >
            For institutes
          </Link>
          <Link
            href="/login"
            className="rounded-md bg-indigo-600 px-3 py-2 text-sm font-medium whitespace-nowrap text-white hover:bg-indigo-700 sm:px-4"
          >
            Sign in
          </Link>
          <ThemeToggle />
        </nav>
      </div>
    </header>
  )
}
