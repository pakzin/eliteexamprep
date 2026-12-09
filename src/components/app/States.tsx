import type { LucideIcon } from 'lucide-react'
import Link from 'next/link'
import type { ReactNode } from 'react'

import { Button, buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export function EmptyState({
  icon: Icon,
  art,
  title,
  description,
  actionLabel,
  actionHref,
  onAction,
}: {
  icon?: LucideIcon
  /** Decorative spot illustration, rendered instead of the icon circle. */
  art?: ReactNode
  title: string
  description: string
  actionLabel?: string
  actionHref?: string
  onAction?: () => void
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed px-6 py-12 text-center">
      {art ? (
        <div className="text-muted-foreground [&_svg]:h-20 [&_svg]:w-auto">{art}</div>
      ) : Icon ? (
        <div className="bg-muted flex size-12 items-center justify-center rounded-full">
          <Icon className="text-muted-foreground size-6" aria-hidden="true" />
        </div>
      ) : null}
      <h2 className="mt-4 text-base font-semibold">{title}</h2>
      <p className="text-muted-foreground mt-1 max-w-sm text-sm">{description}</p>
      {actionLabel &&
        (actionHref ? (
          <Link href={actionHref} className={cn(buttonVariants(), 'mt-4')}>
            {actionLabel}
          </Link>
        ) : (
          <Button type="button" onClick={onAction} className="mt-4">
            {actionLabel}
          </Button>
        ))}
    </div>
  )
}

export function ErrorState({
  title = 'Something went wrong',
  description = 'Please try again. If the problem keeps happening, contact your teacher.',
  onRetry,
}: {
  title?: string
  description?: string
  onRetry?: () => void
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border px-6 py-12 text-center" role="alert">
      <h2 className="text-base font-semibold">{title}</h2>
      <p className="text-muted-foreground mt-1 max-w-sm text-sm">{description}</p>
      {onRetry && (
        <Button type="button" onClick={onRetry} variant="outline" className="mt-4">
          Try again
        </Button>
      )}
    </div>
  )
}

export function InlineError({ message }: { message: string }) {
  return (
    <p className="text-destructive text-sm" role="alert">
      {message}
    </p>
  )
}

export function FormErrorSummary({ errors }: { errors: string[] }) {
  if (errors.length === 0) return null
  return (
    <div className="border-destructive/50 bg-destructive/5 rounded-lg border px-4 py-3" role="alert">
      <p className="text-sm font-medium">Please fix the following:</p>
      <ul className="mt-1 list-disc pl-5 text-sm">
        {errors.map((error) => (
          <li key={error}>{error}</li>
        ))}
      </ul>
    </div>
  )
}

export type { ReactNode }
