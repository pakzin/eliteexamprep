import { getSessionUser } from '@/lib/auth'
import { formatDateTime } from '@/lib/format-date'
import { getPayloadClient } from '@/lib/payload'

export const dynamic = 'force-dynamic'

/** /portal/audit — an orgAdmin sees their own organization's audit entries. */
export default async function AuditPage() {
  const user = await getSessionUser()
  if (!user || !user.organizationId) return null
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

  return (
    <div>
      <h1 className="text-2xl font-bold">Audit log</h1>
      <p className="mt-1 text-sm text-slate-600">
        Grants, invites, role changes, deactivations, class deletions and content publishing for your organization.
        The full log is visible to super admins in the admin panel.
      </p>
      {entries.length === 0 ? (
        <p className="mt-4 text-sm text-slate-500">No audit entries yet.</p>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead>
              <tr className="border-b">
                <th className="py-2 pr-3">When</th>
                <th className="py-2 pr-3">Action</th>
                <th className="py-2 pr-3">Actor</th>
                <th className="py-2 pr-3">Target</th>
                <th className="py-2">Change</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((e) => (
                <tr key={String(e.id)} className="border-b align-top">
                  <td className="py-2 pr-3 whitespace-nowrap">{formatDateTime(e.createdAt)}</td>
                  <td className="py-2 pr-3 font-medium">{e.action}</td>
                  <td className="py-2 pr-3">
                    {typeof e.actor === 'object' ? (e.actor?.name ?? e.actor?.email ?? '—') : '—'}
                    {e.actorRole ? ` (${e.actorRole})` : ''}
                  </td>
                  <td className="py-2 pr-3">
                    {e.targetType} · {String(e.targetId).slice(0, 8)}
                  </td>
                  <td className="py-2 text-slate-600">
                    {e.before || e.after ? (
                      <span>
                        {JSON.stringify(e.before ?? null)} → {JSON.stringify(e.after ?? null)}
                      </span>
                    ) : (
                      '—'
                    )}
                    {e.ip ? <span className="block text-xs text-slate-400">IP {e.ip}</span> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
