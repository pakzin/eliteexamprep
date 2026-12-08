import { getSessionUser } from '@/lib/auth'
import { formatDate } from '@/lib/format-date'
import { countSeatsUsed } from '@/lib/grants'
import { getPayloadClient } from '@/lib/payload'
import { idOf } from '@/lib/access-rules'
import { loadPortalReport } from '@/lib/portal-report'
import { PageHeader } from '@/components/app/PageHeader'
import { EmptyState } from '@/components/app/States'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { AttentionAtRisk } from '@/components/portal/attention-at-risk'
import { AttentionOverdue, type OverdueAssignmentEntry } from '@/components/portal/attention-overdue'
import { AttentionWeakestTopics } from '@/components/portal/attention-weakest-topics'
import { AttentionWeeklySummary } from '@/components/portal/attention-weekly-summary'
import { OnboardingChecklist, type OnboardingStep } from '@/components/portal/onboarding-checklist'
import { Landmark } from 'lucide-react'

export const dynamic = 'force-dynamic'

// Qualification and board names can repeat (e.g. the IB board is
// itself named "International Baccalaureate"), so collapse consecutive
// duplicates instead of printing the same name twice.
function grantLabel(g: any): string {
  const parts = [
    typeof g.qualification === 'object' ? g.qualification?.name : '',
    typeof g.board === 'object' ? g.board?.name : '',
    typeof g.subject === 'object' ? g.subject?.name : '',
  ].filter(Boolean)
  return parts.filter((part, i) => part !== parts[i - 1]).join(' · ')
}

export default async function PortalDashboard() {
  const user = await getSessionUser()
  if (!user || !user.organizationId) return null
  const payload = await getPayloadClient()
  const seatsUsed = await countSeatsUsed(payload, user.organizationId)
  const allGrants: any[] = (
    await payload.find({
      collection: 'examAccess',
      where: { organization: { equals: user.organizationId } },
      limit: 100,
      depth: 1,
      overrideAccess: true,
    })
  ).docs
  const expiring = allGrants.filter((g) => {
    const end = new Date(g.endDate).getTime()
    return g.isActive && end >= Date.now() && end <= Date.now() + 30 * 24 * 60 * 60 * 1000
  })
  const report = await loadPortalReport(payload, {
    organizationId: user.organizationId,
    teacherId: user.role === 'teacher' ? user.id : null,
  })

  // Weekly activity: attempts in the last 7 days, scoped to exactly
  // the students in this report (teachers see only their classes).
  const studentIds = report.students.map((s) => s.id)
  const weekStart = Date.now() - 7 * 24 * 60 * 60 * 1000
  let attemptsThisWeek = 0
  let activeStudents = 0
  if (studentIds.length > 0) {
    const recentAttempts: any[] = (
      await payload.find({
        collection: 'attempts',
        where: { user: { in: studentIds } },
        sort: '-attemptedAt',
        limit: 2000,
        depth: 0,
        overrideAccess: true,
      })
    ).docs
    const inWeek = recentAttempts.filter((a) => new Date(a.attemptedAt).getTime() >= weekStart)
    attemptsThisWeek = inWeek.length
    activeStudents = new Set(inWeek.map((a) => idOf(a.user) ?? String(a.user))).size
  }

  // Overdue assignments, one entry per student per assignment, with
  // the class name resolved from the assignment's own class.
  const allAssignments: any[] = (
    await payload.find({
      collection: 'assignments',
      where: { organization: { equals: user.organizationId } },
      limit: 100,
      depth: 1,
      overrideAccess: true,
    })
  ).docs
  const classNameByAssignment = new Map<string, string>()
  for (const a of allAssignments) {
    classNameByAssignment.set(
      String(a.id),
      typeof a.class === 'object' ? (a.class?.name ?? '') : '',
    )
  }
  const overdueEntries: OverdueAssignmentEntry[] = report.students.flatMap((student) =>
    student.assignments
      .filter((a) => a.status === 'late')
      .map((a) => ({
        studentId: student.id,
        studentName: student.name,
        assignmentId: a.id,
        title: a.title,
        dueAt: a.dueAt,
        className: classNameByAssignment.get(a.id) || student.classes[0] || '—',
      })),
  )

  // Onboarding checklist, orgAdmins only, from live org-wide counts
  // (same step definitions as /portal/settings). Teachers see only
  // the needs-attention content below.
  let onboardingSteps: OnboardingStep[] | null = null
  if (user.role === 'orgAdmin') {
    const isInstitute = user.organization?.type === 'institute'
    const [classCount, teacherCount, studentCount, inviteCount] = await Promise.all([
      payload.find({ collection: 'classes', where: { organization: { equals: user.organizationId } }, limit: 0, depth: 0, overrideAccess: true }).then((r) => r.totalDocs),
      payload
        .find({
          collection: 'users',
          where: { and: [{ organization: { equals: user.organizationId } }, { role: { equals: 'teacher' } }] },
          limit: 0,
          depth: 0,
          overrideAccess: true,
        })
        .then((r) => r.totalDocs),
      payload
        .find({
          collection: 'users',
          where: { and: [{ organization: { equals: user.organizationId } }, { role: { equals: 'student' } }] },
          limit: 0,
          depth: 0,
          overrideAccess: true,
        })
        .then((r) => r.totalDocs),
      payload.find({ collection: 'invites', where: { organization: { equals: user.organizationId } }, limit: 0, depth: 0, overrideAccess: true }).then((r) => r.totalDocs),
    ])
    onboardingSteps = [
      {
        id: 'class',
        title: 'Create a class',
        description: 'Classes group your students so you can assign work and see progress by class.',
        href: '/portal/classes',
        actionLabel: 'Create a class',
        done: classCount > 0,
      },
      ...(isInstitute
        ? [
            {
              id: 'teacher',
              title: 'Add a teacher',
              description: 'Invite a teacher so they can manage their own classes and see student progress.',
              href: '/portal/teachers',
              actionLabel: 'Add a teacher',
              done: teacherCount > 0,
            },
          ]
        : []),
      {
        id: 'students',
        title: 'Invite students',
        description: 'Send student invites by email or CSV. Invited students set their own password when they accept.',
        href: '/portal/invites',
        actionLabel: 'Invite students',
        done: inviteCount > 0 || studentCount > 0,
      },
      {
        id: 'assignment',
        title: 'Assign first practice',
        description: 'Set topic practice, a quiz or a study item for a class, with a due date.',
        href: '/portal/assignments',
        actionLabel: 'Create an assignment',
        done: allAssignments.length > 0,
      },
    ]
  }

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Needs attention"
        description={`${user.organization?.name ?? ''} · ${user.organization?.type === 'institute' ? 'Institute portal' : 'Independent teacher portal'} · ${seatsUsed} student seat${seatsUsed === 1 ? '' : 's'} in use`}
      />

      {onboardingSteps && <OnboardingChecklist organizationId={user.organizationId} steps={onboardingSteps} />}

      <AttentionWeeklySummary
        attemptsThisWeek={attemptsThisWeek}
        activeStudents={activeStudents}
        totalStudents={report.students.length}
      />

      <AttentionAtRisk students={report.students} />

      <AttentionOverdue entries={overdueEntries} />

      <AttentionWeakestTopics students={report.students} classes={report.classes} />

      <section aria-label="Your exam access">
        <h2 className="text-lg font-semibold">Your exam access</h2>
        {allGrants.length === 0 ? (
          <div className="mt-3">
            <EmptyState
              icon={Landmark}
              title="No exam access yet"
              description="The super admin grants exam access from the admin panel. Students can only practise exams their organization has access to."
            />
          </div>
        ) : (
          <ul className="mt-3 space-y-2">
            {allGrants.map((g) => (
              <li key={String(g.id)}>
                <Card>
                  <CardContent className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-medium">{grantLabel(g)}</p>
                      <p className="text-muted-foreground text-sm tnum">
                        {seatsUsed} / {g.seatLimit} seats used · {formatDate(g.startDate)} – {formatDate(g.endDate)}
                      </p>
                    </div>
                    <Badge variant={g.isActive ? 'success' : 'secondary'}>{g.isActive ? 'Active' : 'Inactive'}</Badge>
                  </CardContent>
                </Card>
              </li>
            ))}
          </ul>
        )}
        {expiring.length > 0 && (
          <p className="mt-3 rounded-md border border-warning/50 bg-warning/10 px-3 py-2 text-sm">
            {expiring.length} grant{expiring.length === 1 ? '' : 's'} expire{expiring.length === 1 ? 's' : ''} in the
            next 30 days. Contact Elite Exam Prep to renew.
          </p>
        )}
      </section>
    </div>
  )
}
