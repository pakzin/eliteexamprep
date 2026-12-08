import { PageHeader } from '@/components/app/PageHeader'
import { ErrorState } from '@/components/app/States'
import { AuditTable, type AuditTableRow } from '@/components/portal/audit-table'
import { getSessionUser } from '@/lib/auth'
import { formatDateTime } from '@/lib/format-date'
import { getPayloadClient } from '@/lib/payload'

export const dynamic = 'force-dynamic'

/**
 * /portal/audit — orgAdmin only. The portal layout already
 * redirects students (to /app) and superAdmins (to /admin), but this
 * page re-checks the role itself: teachers must never see audit
 * entries (the auditLogs collection read access and
 * canAccessAuditLog both return false for teachers), and superAdmins
 * use the full log in the admin panel.
 * Scope is decided server-side (organization filter + overrideAccess
 * Local API); the browser only searches/filters the rows it is given.
 */
export default async function AuditPage() {
  const user = await getSessionUser()
  if (!user) return null
  if (user.role === 'superAdmin') {
    return (
      <div>
        <PageHeader title="Audit log" description="Super admins see the full audit log in the admin panel." />
        <ErrorState title="Use the admin panel" description="The full audit log, across all organizations, is in /admin under Operations → Audit Logs." />
      </div>
    )
  }
  if (user.role !== 'orgAdmin') {
    return (
      <div>
        <PageHeader title="Audit log" description="Grants, invites, role changes, deactivations, class deletions and content publishing." />
        <ErrorState title="Not available" description="The audit log is only available to your organization's admin." />
      </div>
    )
  }
  if (!user.organizationId) return null

  const payload = await getPayloadClient()
  const entries: any[] = (
    await payload.find({
      collection: 'auditLogs',
      where: { organization: { equals: user.organizationId } },
      sort: '-createdAt',
      limit: 100,
      depth: 1,
      overrideAccess: true,
    })
  ).docs

  const rows: AuditTableRow[] = entries.map((e) => ({
    id: String(e.id),
    actorName:
      typeof e.actor === 'object'
        ? (e.actor?.name ?? e.actor?.email ?? 'System')
        : 'System',
    actorRole: e.actorRole ?? null,
    organizationName:
      typeof e.organization === 'object' ? (e.organization?.name ?? '—') : (user.organization?.name ?? '—'),
    action: e.action,
    targetType: e.targetType,
    targetId: String(e.targetId),
    before: e.before ?? null,
    after: e.after ?? null,
    ip: e.ip ?? null,
    timeLabel: formatDateTime(e.createdAt),
    timeIso: e.createdAt,
  }))

  return (
    <div>
      <PageHeader
        title="Audit log"
        description="Grants, invites, role changes, deactivations, class deletions and content publishing for your organization. The full log is visible to super admins in the admin panel."
      />
      <AuditTable rows={rows} />
    </div>
  )
}
