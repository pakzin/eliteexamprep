import Link from 'next/link'
import { TriangleAlert } from 'lucide-react'

import { EmptyState } from '@/components/app/States'
import { Badge } from '@/components/ui/badge'
import { buttonVariants } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { formatDate } from '@/lib/format-date'
import type { PortalStudentReport } from '@/lib/portal-report'
import { cn } from '@/lib/utils'

const FLAG_LABELS: Record<string, string> = {
  inactive: 'Inactive',
  'accuracy-drop': 'Accuracy drop',
  'overdue-assignments': 'Overdue assignments',
}

/**
 * At-risk students, with the reason for every flag (from
 * `flagAtRisk`: inactive 7+ days, accuracy down 15+ points, or
 * 2+ overdue assignments). Each student links to their profile
 * at /portal/students/[id].
 */
export function AttentionAtRisk({ students }: { students: PortalStudentReport[] }) {
  const atRisk = [...students]
    .filter((s) => s.flags.length > 0)
    .sort((a, b) => b.flags.length - a.flags.length || a.name.localeCompare(b.name))

  return (
    <section aria-label="At-risk students">
      <h2 className="text-lg font-semibold">
        At-risk students{' '}
        <span className="text-muted-foreground text-sm font-normal tnum">({atRisk.length})</span>
      </h2>
      {atRisk.length === 0 ? (
        <div className="mt-3">
          <EmptyState
            icon={TriangleAlert}
            title="No students are flagged right now"
            description="A student is flagged when they have been inactive for 7+ days, their accuracy has fallen 15+ points, or they have 2+ overdue assignments."
          />
        </div>
      ) : (
        <ul className="mt-3 space-y-2">
          {atRisk.map((student) => (
            <li key={student.id}>
              <Card>
                <CardContent className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <Link
                      href={`/portal/students/${student.id}`}
                      className="font-medium underline-offset-4 hover:underline"
                    >
                      {student.name}
                    </Link>
                    <p className="text-muted-foreground text-sm">
                      {student.classes.join(', ') || 'No class'}
                      {student.lastActivityAt
                        ? ` · last active ${formatDate(student.lastActivityAt)}`
                        : ' · no activity yet'}
                    </p>
                    <ul className="mt-2 flex flex-wrap gap-1.5">
                      {student.flags.map((flag) => (
                        <li key={flag.type}>
                          <Badge variant={flag.type === 'inactive' ? 'warning' : 'destructive'}>
                            {FLAG_LABELS[flag.type] ?? 'Flagged'}: {flag.detail}
                          </Badge>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <Link
                    href={`/portal/students/${student.id}`}
                    className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'min-h-11')}
                  >
                    View profile
                  </Link>
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
