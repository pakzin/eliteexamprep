import Link from 'next/link'
import { TrendingDown } from 'lucide-react'

import { MasteryBadge } from '@/components/MasteryBadge'
import { EmptyState } from '@/components/app/States'
import { buttonVariants } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { masteryLabel } from '@/lib/mastery'
import type { PortalStudentReport } from '@/lib/portal-report'
import { cn } from '@/lib/utils'

/**
 * Each class's weakest topic: the topic with the lowest average
 * mastery across the class's students, counting only students
 * with enough data (3+ attempts, the same threshold mastery
 * itself uses). When no topic in a class has enough data, the
 * class reports "insufficient data" instead of a guess.
 */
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
            const members = students.filter((s) => s.classes.includes(klass.name))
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

function weakestTopic(members: PortalStudentReport[]): {
  topicName: string
  subjectName: string
  averageMastery: number
  studentsWithData: number
} | null {
  const byTopic = new Map<string, { topicName: string; subjectName: string; values: number[] }>()
  for (const student of members) {
    for (const cell of student.perTopic) {
      if (cell.attemptCount < 3 || cell.mastery === null) continue
      const key = cell.topicId
      const entry = byTopic.get(key) ?? { topicName: cell.topicName, subjectName: cell.subjectName, values: [] }
      entry.values.push(cell.mastery)
      byTopic.set(key, entry)
    }
  }
  let weakest: { topicName: string; subjectName: string; averageMastery: number; studentsWithData: number } | null =
    null
  for (const entry of byTopic.values()) {
    const averageMastery = entry.values.reduce((sum, v) => sum + v, 0) / entry.values.length
    const candidate = {
      topicName: entry.topicName,
      subjectName: entry.subjectName,
      averageMastery,
      studentsWithData: entry.values.length,
    }
    if (
      !weakest ||
      candidate.averageMastery < weakest.averageMastery ||
      (candidate.averageMastery === weakest.averageMastery &&
        (candidate.studentsWithData > weakest.studentsWithData ||
          (candidate.studentsWithData === weakest.studentsWithData &&
            candidate.topicName.localeCompare(weakest.topicName) < 0)))
    ) {
      weakest = candidate
    }
  }
  return weakest
}
