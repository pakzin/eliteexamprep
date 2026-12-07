import Link from 'next/link'
import { getSessionUser } from '@/lib/auth'
import { formatDate } from '@/lib/format-date'
import { countSeatsUsed } from '@/lib/grants'
import { getPayloadClient } from '@/lib/payload'
import { loadPortalReport } from '@/lib/portal-report'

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
  const atRisk = report.students.filter((s) => s.flags.length > 0)

  return (
    <div>
      <h1 className="text-2xl font-bold">{user.organization?.name}</h1>
      <p className="mt-1 text-slate-600">
        {user.organization?.type === 'institute' ? 'Institute portal' : 'Independent teacher portal'} · {seatsUsed} student seat{seatsUsed === 1 ? '' : 's'} in use
      </p>

      <section className="mt-8">
        <h2 className="text-lg font-semibold">Your exam access</h2>
        {allGrants.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">No exam access has been granted yet. The super admin grants access from the admin panel.</p>
        ) : (
          <ul className="mt-3 space-y-3">
            {allGrants.map((g) => (
              <li key={String(g.id)} className="rounded-lg bg-white p-4 ring-1 ring-slate-200">
                <p className="font-medium">{grantLabel(g)}</p>
                <p className="mt-1 text-sm text-slate-500">
                  {g.isActive ? 'Active' : 'Inactive'} · {seatsUsed} / {g.seatLimit} seats used · {formatDate(g.startDate)} – {formatDate(g.endDate)}
                </p>
              </li>
            ))}
          </ul>
        )}
        {expiring.length > 0 && (
          <p className="mt-3 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800 ring-1 ring-amber-200">
            {expiring.length} grant{expiring.length === 1 ? '' : 's'} expire{expiring.length === 1 ? 's' : ''} in the next 30 days. Contact Elite Exam Prep to renew.
          </p>
        )}
      </section>

      <section className="mt-8">
        <h2 className="text-lg font-semibold">At-risk students</h2>
        {atRisk.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">No students are flagged right now.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {atRisk.map((s) => (
              <li key={s.id} className="rounded-lg bg-white p-4 ring-1 ring-slate-200">
                <p className="font-medium">{s.name}</p>
                <p className="mt-1 text-sm text-slate-600">{s.flags.map((f) => f.detail).join(' · ')}</p>
                <Link href="/portal/progress" className="mt-1 inline-block text-sm text-indigo-600 underline">
                  Open class progress
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-8">
        <h2 className="text-lg font-semibold">Overdue assignments</h2>
        {report.students.flatMap((s) => s.assignments.filter((a) => a.status === 'late').map((a) => ({ student: s, assignment: a }))).length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">Nothing overdue.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {report.students.flatMap((s) =>
              s.assignments
                .filter((a) => a.status === 'late')
                .map((a) => (
                  <li key={`${s.id}-${a.id}`} className="rounded-lg bg-white px-4 py-3 ring-1 ring-slate-200 text-sm">
                    <span className="font-medium">{a.title}</span> — {s.name} · due {formatDate(a.dueAt)}
                  </li>
                )),
            )}
          </ul>
        )}
      </section>
    </div>
  )
}
