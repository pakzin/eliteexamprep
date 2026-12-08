import Link from 'next/link'

import { PageHeader } from '@/components/app/PageHeader'
import { InviteMgmtCreateDialog } from '@/components/portal/invite-mgmt-create-dialog'
import { InviteMgmtTable, type InviteMgmtRow, type InviteState } from '@/components/portal/invite-mgmt-table'
import { buttonVariants } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { getSessionUser } from '@/lib/auth'
import { formatDate } from '@/lib/format-date'
import { getPayloadClient } from '@/lib/payload'
import { cn } from '@/lib/utils'

export const dynamic = 'force-dynamic'

type StateFilter = InviteState | 'all'

const FILTERS: { key: StateFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'pending', label: 'Pending' },
  { key: 'accepted', label: 'Accepted' },
  { key: 'expired', label: 'Expired' },
]

/**
 * Invite management: pending / accepted / expired states derived
 * from `acceptedAt` and `expiresAt` vs now (invites have no status
 * field). Teachers see student invites only, matching the Students
 * page scoping; orgAdmins see teacher invites too. Single invites
 * go through the shared InviteForms in the Dialog; CSV invites
 * use the shared CSV form below the table. Resend is wired to the
 * existing invites route; revoke has no endpoint (see
 * InviteMgmtTable) and is reported to the coordinator.
 */
export default async function InvitesPage({
  searchParams,
}: {
  searchParams: Promise<{ state?: string }>
}) {
  const params = await searchParams
  const stateFilter: StateFilter =
    params.state === 'pending' || params.state === 'accepted' || params.state === 'expired' ? params.state : 'all'
  const user = await getSessionUser()
  if (!user || !user.organizationId) return null
  const payload = await getPayloadClient()

  const org: any = await payload
    .findByID({ collection: 'organizations', id: user.organizationId, depth: 0, overrideAccess: true })
    .catch(() => null)
  const canInviteTeacher = user.role === 'orgAdmin' && org?.type === 'institute'

  const classWhere: Record<string, unknown> = { organization: { equals: user.organizationId } }
  if (user.role === 'teacher') classWhere.teachers = { contains: user.id }
  const classes: any[] = (
    await payload.find({ collection: 'classes', where: classWhere as never, limit: 100, depth: 0, overrideAccess: true })
  ).docs

  const invites: any[] = (
    await payload.find({
      collection: 'invites',
      where: {
        and: [
          { organization: { equals: user.organizationId } },
          ...(user.role === 'teacher' ? [{ role: { equals: 'student' } }] : []),
        ],
      },
      sort: '-createdAt',
      limit: 100,
      depth: 1,
      overrideAccess: true,
    })
  ).docs

  const now = Date.now()
  const rows: InviteMgmtRow[] = invites.map((i) => ({
    id: String(i.id),
    email: i.email,
    role: i.role,
    className: typeof i.class === 'object' ? (i.class?.name ?? null) : null,
    expiresLabel: formatDate(i.expiresAt),
    state: i.acceptedAt ? 'accepted' : new Date(i.expiresAt).getTime() < now ? 'expired' : 'pending',
  }))
  const counts: Record<StateFilter, number> = {
    all: rows.length,
    pending: rows.filter((r) => r.state === 'pending').length,
    accepted: rows.filter((r) => r.state === 'accepted').length,
    expired: rows.filter((r) => r.state === 'expired').length,
  }
  const visibleRows = stateFilter === 'all' ? rows : rows.filter((r) => r.state === stateFilter)

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Invites"
        description="Every invite sent by your organization. Pending invites expire after 7 days; resending gives a fresh 7-day link."
        breadcrumbs={[{ label: 'Portal', href: '/portal' }, { label: 'Invites' }]}
        action={
          <InviteMgmtCreateDialog
            classes={classes.map((c) => ({ id: String(c.id), name: c.name }))}
            canInviteTeacher={canInviteTeacher}
          />
        }
      />

      <nav aria-label="Filter invites by status" className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <Link
            key={f.key}
            href={f.key === 'all' ? '/portal/invites' : `/portal/invites?state=${f.key}`}
            aria-current={stateFilter === f.key ? 'page' : undefined}
            className={cn(
              buttonVariants({ variant: stateFilter === f.key ? 'default' : 'outline', size: 'sm' }),
              'min-h-11 tnum',
            )}
          >
            {f.label} ({counts[f.key]})
          </Link>
        ))}
      </nav>

      <InviteMgmtTable rows={visibleRows} />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Manage students</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Link href="/portal/students" className={cn(buttonVariants({ variant: 'outline' }), 'min-h-11')}>
            Students &amp; invites
          </Link>
          <Link href="/portal/settings" className={cn(buttonVariants({ variant: 'outline' }), 'min-h-11')}>
            Settings &amp; seats
          </Link>
        </CardContent>
      </Card>
    </div>
  )
}
