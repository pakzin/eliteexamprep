import Link from 'next/link'

import { PageHeader } from '@/components/app/PageHeader'
import { Badge } from '@/components/ui/badge'
import { buttonVariants } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { OnboardingChecklist, type OnboardingStep } from '@/components/portal/onboarding-checklist'
import { SeatsPanel, type SeatsGrantRow } from '@/components/portal/seats-panel'
import { getSessionUser } from '@/lib/auth'
import { countSeatsUsed, getLiveGrants } from '@/lib/grants'
import { getPayloadClient } from '@/lib/payload'
import { cn } from '@/lib/utils'

export const dynamic = 'force-dynamic'

// Qualification and board names can repeat (e.g. the IB board is
// itself named "International Baccalaureate"), so collapse consecutive
// duplicates instead of printing the same name twice (same helper
// as the portal home).
function grantLabel(g: any): string {
  const parts = [
    typeof g.qualification === 'object' ? g.qualification?.name : '',
    typeof g.board === 'object' ? g.board?.name : '',
    typeof g.subject === 'object' ? g.subject?.name : '',
  ].filter(Boolean)
  return parts.filter((part, i) => part !== parts[i - 1]).join(' · ')
}

/**
 * Organization settings (orgAdmins; teachers land here from the
 * profile link and get the same read-only view). No organization
 * details are edited here — the page shows the organization's
 * details, the seats panel, and the onboarding checklist. All
 * numbers come from live Local API queries and the existing
 * `getLiveGrants` / `countSeatsUsed` helpers in `src/lib/grants.ts`;
 * no shared helper was missing for this page.
 */
export default async function SettingsPage() {
  const user = await getSessionUser()
  if (!user || !user.organizationId) return null
  const payload = await getPayloadClient()

  const org: any = await payload
    .findByID({ collection: 'organizations', id: user.organizationId, depth: 0, overrideAccess: true })
    .catch(() => null)
  if (!org) return null

  const isInstitute = org.type === 'institute'
  const liveGrants = await getLiveGrants(payload, user.organizationId)
  const liveIds = new Set(liveGrants.map((g) => g.id))
  const seatsUsed = await countSeatsUsed(payload, user.organizationId)

  const allGrants: any[] = (
    await payload.find({
      collection: 'examAccess',
      where: { organization: { equals: user.organizationId } },
      sort: 'endDate',
      limit: 100,
      depth: 1,
      overrideAccess: true,
    })
  ).docs
  const now = Date.now()
  const grantRows: SeatsGrantRow[] = allGrants.map((g) => {
    const end = new Date(g.endDate).getTime()
    const start = new Date(g.startDate).getTime()
    return {
      id: String(g.id),
      label: grantLabel(g),
      seatLimit: g.seatLimit,
      startDate: g.startDate,
      endDate: g.endDate,
      status: liveIds.has(String(g.id))
        ? 'active'
        : !g.isActive
          ? 'inactive'
          : end < now
            ? 'expired'
            : start > now
              ? 'not-started'
              : 'inactive',
    }
  })

  // Onboarding done-states, all from live counts. Teachers are
  // counted from staff users (role `teacher`); the teacher step
  // is hidden entirely for independent-teacher organizations.
  const [classCount, teacherCount, studentCount, inviteCount, assignmentCount] = await Promise.all([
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
    payload.find({ collection: 'assignments', where: { organization: { equals: user.organizationId } }, limit: 0, depth: 0, overrideAccess: true }).then((r) => r.totalDocs),
  ])

  const steps: OnboardingStep[] = [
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
      done: assignmentCount > 0,
    },
  ]

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Settings"
        description={`${org.name} · ${isInstitute ? 'Institute' : 'Independent teacher'} · ${user.role === 'orgAdmin' ? 'Admin' : 'Teacher'}`}
        breadcrumbs={[{ label: 'Portal', href: '/portal' }, { label: 'Settings' }]}
      />

      {org.status === 'suspended' && (
        <p className="rounded-md border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm" role="alert">
          This organization is suspended. Students cannot access content until the super admin reactivates it.
          Your data and history are kept.
        </p>
      )}

      <OnboardingChecklist organizationId={user.organizationId} steps={steps} />

      <section aria-label="Organization details">
        <h2 className="text-lg font-semibold">Organization</h2>
        <Card className="mt-3">
          <CardContent className="flex flex-col gap-2">
            <p className="text-base font-medium">{org.name}</p>
            <dl className="grid gap-2 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-muted-foreground">Type</dt>
                <dd>{isInstitute ? 'Institute' : 'Independent teacher'}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Contact email</dt>
                <dd className="break-all">{org.contactEmail}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Slug</dt>
                <dd className="tnum break-all">{org.slug}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Status</dt>
                <dd>
                  <Badge variant={org.status === 'active' ? 'success' : 'destructive'}>
                    {org.status === 'active' ? 'Active' : 'Suspended'}
                  </Badge>
                </dd>
              </div>
            </dl>
            {user.role !== 'orgAdmin' && (
              <p className="text-muted-foreground text-sm">
                Only an orgAdmin can change organization details. Ask your orgAdmin or the super admin to make
                changes.
              </p>
            )}
          </CardContent>
        </Card>
      </section>

      <section aria-label="Seats and exam access">
        <h2 className="text-lg font-semibold">Seats and exam access</h2>
        <div className="mt-3">
          <SeatsPanel grants={grantRows} seatsUsed={seatsUsed} />
        </div>
      </section>

      <section aria-label="Manage">
        <h2 className="text-lg font-semibold">Manage</h2>
        <Card className="mt-3">
          <CardHeader>
            <CardTitle className="text-base">People and work</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Link href="/portal/invites" className={cn(buttonVariants({ variant: 'outline' }), 'min-h-11')}>
              Invites
            </Link>
            <Link href="/portal/classes" className={cn(buttonVariants({ variant: 'outline' }), 'min-h-11')}>
              Classes
            </Link>
            <Link href="/portal/students" className={cn(buttonVariants({ variant: 'outline' }), 'min-h-11')}>
              Students
            </Link>
            {isInstitute && user.role === 'orgAdmin' && (
              <Link href="/portal/teachers" className={cn(buttonVariants({ variant: 'outline' }), 'min-h-11')}>
                Teachers
              </Link>
            )}
            <Link href="/portal/assignments" className={cn(buttonVariants({ variant: 'outline' }), 'min-h-11')}>
              Assignments
            </Link>
          </CardContent>
        </Card>
      </section>
    </div>
  )
}
