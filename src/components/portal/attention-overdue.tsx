import Link from 'next/link'
import { CalendarClock } from 'lucide-react'

import { EmptyState } from '@/components/app/States'
import { Badge } from '@/components/ui/badge'
import { buttonVariants } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { formatDate } from '@/lib/format-date'
import { cn } from '@/lib/utils'

export interface OverdueAssignmentEntry {
  studentId: string
  studentName: string
  assignmentId: string
  title: string
  dueAt: string
  className: string
}

/**
 * Overdue assignments, one row per student per assignment, with
 * the class and the due date. Each student links to their profile
 * at /portal/students/[id].
 */
export function AttentionOverdue({ entries }: { entries: OverdueAssignmentEntry[] }) {
  const sorted = [...entries].sort(
    (a, b) => new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime() || a.studentName.localeCompare(b.studentName),
  )

  return (
    <section aria-label="Overdue assignments">
      <h2 className="text-lg font-semibold">
        Overdue assignments{' '}
        <span className="text-muted-foreground text-sm font-normal tnum">({sorted.length})</span>
      </h2>
      {sorted.length === 0 ? (
        <div className="mt-3">
          <EmptyState
            icon={CalendarClock}
            title="Nothing overdue"
            description="Assignments past their due date with work still outstanding will show up here."
            actionLabel="View assignments"
            actionHref="/portal/assignments"
          />
        </div>
      ) : (
        <ul className="mt-3 space-y-2">
          {sorted.map((entry) => (
            <li key={`${entry.studentId}-${entry.assignmentId}`}>
              <Card>
                <CardContent className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium">{entry.title}</p>
                    <p className="text-muted-foreground text-sm">
                      <Link
                        href={`/portal/students/${entry.studentId}`}
                        className="underline-offset-4 hover:underline"
                      >
                        {entry.studentName}
                      </Link>
                      {` · ${entry.className} · due ${formatDate(entry.dueAt)}`}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="destructive">Overdue</Badge>
                    <Link
                      href="/portal/assignments"
                      className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'min-h-11')}
                    >
                      View assignments
                    </Link>
                  </div>
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
