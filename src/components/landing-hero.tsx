import Link from 'next/link'

import { LandingScreenshot } from '@/components/landing-screenshot'

export function LandingHero() {
  return (
    <section className="mx-auto w-full max-w-[1200px] px-4 pt-12 pb-10 sm:pt-16">
      <p className="text-sm font-semibold tracking-wide text-indigo-600 uppercase">
        IB · IGCSE · A-Level Mathematics
      </p>
      <h1 className="mt-2 max-w-3xl text-2xl font-bold tracking-tight sm:text-[32px] sm:leading-10">
        Elite Exam Prep
      </h1>
      <p className="mt-4 max-w-3xl text-base text-muted-foreground sm:text-xl">
        Practice questions with worked solutions, hints and topic mastery — licensed to institutes and
        independent teachers, who invite their students.
      </p>
      <div className="mt-8 flex flex-wrap gap-3">
        <Link
          href="/login"
          className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
        >
          Sign in
        </Link>
        <Link
          href="#how-it-works"
          className="rounded-md px-4 py-2 text-sm font-medium ring-1 ring-border hover:bg-accent"
        >
          For institutes
        </Link>
      </div>
      <p className="mt-4 max-w-3xl text-sm text-muted-foreground">
        Students join by invite only. If you were invited, use the link in your email to set a password.
      </p>
      <div className="mt-10">
        <LandingScreenshot
          src="/landing/today.png"
          alt="The student Today screen, showing what to practise next, due reviews and assigned work"
          caption="The student Today screen: what to practise next, due reviews and assigned work."
          priority
        />
      </div>
    </section>
  )
}
