import Link from 'next/link'

export function LandingFooter() {
  return (
    <footer className="border-t border-border">
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-4 px-4 py-8 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground">
          Elite Exam Prep — exam preparation for IB, IGCSE and A-Level Mathematics.
        </p>
        <nav className="flex flex-wrap gap-1" aria-label="Footer">
          <Link
            href="/privacy"
            className="rounded-md px-3 py-2 text-sm text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            Privacy
          </Link>
          <Link
            href="/terms"
            className="rounded-md px-3 py-2 text-sm text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            Terms
          </Link>
          <Link
            href="/login"
            className="rounded-md px-3 py-2 text-sm text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            Sign in
          </Link>
        </nav>
      </div>
    </footer>
  )
}
