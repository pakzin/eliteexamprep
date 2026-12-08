import Link from 'next/link'
import { TrendingDown } from 'lucide-react'

import { MasteryBadge } from '@/components/MasteryBadge'
import { EmptyState } from '@/components/app/States'
import { buttonVariants } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { masteryLabel } from '@/lib/mastery'
import type { PortalStudentReport } from '@/lib/portal-report'
import { cn } from '@/lib/utils'
import { membersOfClass, weakestTopic } from './weakest-topic'
export function AttentionWeakestTopics({
  students,
  classes,
}: {
  students: PortalStudentReport[]
  classes: { id: string; name: string }[]
}) {
  return (
    <section aria-label="Weakest topic per class">
      <h2 className="text-lg font-semibold">Weakest topic per class</h2>
      {classes.length === 0 ? (
        <div className="mt-3">
          <EmptyState
            icon={TrendingDown}
            title="No classes yet"
            description="Create a class and invite students to see each class's weakest topic here."
            actionLabel="View classes"
            actionHref="/portal/classes"
          />
        </div>
      ) : (
        <ul className="mt-3 grid gap-3 sm:grid-cols-2">
          {classes.map((klass) => {
            const members = membersOfClass(students, klass.id)
            const weakest = weakestTopic(members)
            return (
              <li key={klass.id}>
                <Card>
                  <CardContent className="flex flex-col gap-2">
                    <Link
                      href={`/portal/classes/${klass.id}`}
                      className="font-medium underline-offset-4 hover:underline"
                    >
                      {klass.name}
                    </Link>
                    {members.length === 0 ? (
                      <p className="text-muted-foreground text-sm">No students in this class yet.</p>
                    ) : !weakest ? (
                      <>
                        <MasteryBadge label="Insufficient data" />
                        <p className="text-muted-foreground text-sm">
                          No topic has enough attempts yet (3+ per student) to judge.
                        </p>
                      </>
                    ) : (
                      <>
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-medium">{weakest.topicName}</p>
                          <MasteryBadge label={masteryLabel(3, weakest.averageMastery)} />
                        </div>
                        <p className="text-muted-foreground text-sm tnum">
                          {weakest.subjectName ? `${weakest.subjectName} · ` : ''}
                          {Math.round(weakest.averageMastery * 100)}% average mastery · based on{' '}
                          {weakest.studentsWithData} {weakest.studentsWithData === 1 ? 'student' : 'students'} with
                          enough data, of {members.length} in the class.
                        </p>
                      </>
                    )}
                    <div>
                      <Link
                        href={`/portal/progress?classId=${klass.id}`}
                        className={cn(buttonVariants({ variant: 'outline', size: 'sm' }))}
                      >
                        View class progress
                      </Link>
                    </div>
                  </CardContent>
                </Card>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
