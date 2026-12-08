import type { LucideIcon } from 'lucide-react'
import Link from 'next/link'
import type { ReactNode } from 'react'

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { cn } from '@/lib/utils'

export function StatCard({
  title,
  value,
  description,
  icon: Icon,
  href,
  action,
}: {
  title: string
  value: ReactNode
  description?: string
  icon?: LucideIcon
  href?: string
  action?: ReactNode
}) {
  const body = (
    <Card className={cn('gap-3 py-5', href && 'transition-shadow hover:shadow-md')}>
      <CardHeader className="flex-row items-center justify-between gap-2 pb-0">
        <CardTitle className="text-sm font-medium">{title}</CardTitle>
        {Icon && <Icon className="text-muted-foreground size-4" aria-hidden="true" />}
      </CardHeader>
      <CardContent>
        <div className="text-2xl font-bold tracking-tight tnum">{value}</div>
        {description && <p className="text-muted-foreground mt-1 text-xs">{description}</p>}
        {action && <div className="mt-3">{action}</div>}
      </CardContent>
    </Card>
  )
  if (href) {
    return (
      <Link href={href} className="block" aria-label={`${title}: ${typeof value === 'string' ? value : ''}`}>
        {body}
      </Link>
    )
  }
  return body
}
