import { Activity, Users } from 'lucide-react'

import { StatCard } from '@/components/app/StatCard'

/**
 * Weekly activity summary: attempts in the last 7 days and how
 * many of the students in scope were active in that window.
 */
export function AttentionWeeklySummary({
  attemptsThisWeek,
  activeStudents,
  totalStudents,
}: {
  attemptsThisWeek: number
  activeStudents: number
  totalStudents: number
}) {
  return (
    <section aria-label="Weekly activity">
      <h2 className="sr-only">This week</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <StatCard
          title="Attempts this week"
          value={attemptsThisWeek}
          description="Answers submitted in the last 7 days."
          icon={Activity}
        />
        <StatCard
          title="Active students this week"
          value={`${activeStudents} of ${totalStudents}`}
          description={
            totalStudents === 0
              ? 'No students in scope yet.'
              : 'Students with at least one attempt in the last 7 days.'
          }
          icon={Users}
        />
      </div>
    </section>
  )
}
