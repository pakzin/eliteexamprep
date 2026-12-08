import { ClipboardList } from 'lucide-react'

import { EmptyState } from '@/components/app/States'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { formatDate } from '@/lib/format-date'
import { AssignmentStatusBadge } from './assignment-status-badge'

export interface AssignmentListStudent {
  id: string
  name: string
  status: string
  scorePercent: number | null
}

export interface AssignmentListItem {
  id: string
  title: string
  type: string
  dueAt: string
  status: string
  className: string
  students: AssignmentListStudent[]
}

const TYPE_LABELS: Record<string, string> = {
  topicPractice: 'Topic practice',
  quiz: 'Quiz',
  studyItem: 'Study item',
}

/**
 * Current assignments with per-student status and score. The status
 * and score for each student come from `loadPortalReport` (which
 * derives them with `assignmentStatusForStudent` from the student's
 * sessions / quiz attempts / completions); this component only
 * renders what the page resolved — it invents no fields.
 */
export function AssignmentList({ assignments }: { assignments: AssignmentListItem[] }) {
  if (assignments.length === 0) {
    return (
      <EmptyState
        icon={ClipboardList}
        title="No assignments yet"
        description="Set topic practice, a quiz or a study item for a class, with a due date. Students see it under “Assigned to you”."
        actionLabel="Create assignment"
        actionHref="/portal/assignments?new=1"
      />
    )
  }

  return (
    <ul className="space-y-4">
      {assignments.map((assignment) => {
        const completed = assignment.students.filter((s) => s.status === 'completed').length
        return (
          <li key={assignment.id}>
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <CardTitle>{assignment.title}</CardTitle>
                  <p className="text-muted-foreground text-sm">
                    {assignment.className} · {TYPE_LABELS[assignment.type] ?? assignment.type} · due{' '}
                    {formatDate(assignment.dueAt)} · {assignment.status}
                    {assignment.students.length > 0
                      ? ` · ${completed} of ${assignment.students.length} completed`
                      : ''}
                  </p>
                </div>
              </CardHeader>
              <CardContent>
                {assignment.students.length === 0 ? (
                  <p className="text-muted-foreground text-sm">No students in this class yet.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[480px] text-left text-sm">
                      <thead>
                        <tr className="border-b">
                          <th scope="col" className="py-1 pr-3 font-medium">
                            Student
                          </th>
                          <th scope="col" className="py-1 pr-3 font-medium">
                            Status
                          </th>
                          <th scope="col" className="py-1 font-medium">
                            Score
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {assignment.students.map((student) => (
                          <tr key={student.id} className="border-b last:border-b-0">
                            <td className="py-1 pr-3">{student.name}</td>
                            <td className="py-1 pr-3">
                              <AssignmentStatusBadge status={student.status} />
                            </td>
                            <td className="tnum py-1">
                              {student.scorePercent === null || student.scorePercent === undefined
                                ? '—'
                                : `${student.scorePercent}%`}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardContent>
            </Card>
          </li>
        )
      })}
    </ul>
  )
}
