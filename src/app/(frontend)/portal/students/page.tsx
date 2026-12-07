import { CsvInviteForm, InviteForm } from '@/components/InviteForms'
import { ResendInviteButton, StudentRowActions } from '@/components/StudentActions'
import { getSessionUser } from '@/lib/auth'
import { formatDate } from '@/lib/format-date'
import { getPayloadClient } from '@/lib/payload'

export const dynamic = 'force-dynamic'


export default async function StudentsPage() {
  const user = await getSessionUser()
  if (!user || !user.organizationId) return null
  const payload = await getPayloadClient()

  const classWhere: Record<string, unknown> = { organization: { equals: user.organizationId } }
  if (user.role === 'teacher') classWhere.teachers = { contains: user.id }
  const classes: any[] = (
    await payload.find({ collection: 'classes', where: classWhere as never, limit: 100, depth: 1, overrideAccess: true })
  ).docs
  const visibleStudentIds = new Set<string>()
  for (const c of classes) for (const s of c.students ?? []) visibleStudentIds.add(String(typeof s === 'object' ? s.id : s))

  const students: any[] = (
    await payload.find({
      collection: 'users',
      where: {
        and: [
          { organization: { equals: user.organizationId } },
          { role: { equals: 'student' } },
          ...(user.role === 'teacher' && visibleStudentIds.size ? [{ id: { in: [...visibleStudentIds] } }] : []),
        ],
      },
      limit: 500,
      depth: 0,
      overrideAccess: true,
    })
  ).docs

  // Pending invites (server route, org-scoped) — fetched via the
  // Local API here so the page never trusts the browser for scope.
  // Teachers only see student invites; teacher invites are an
  // orgAdmin matter and carry no detail a teacher needs.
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

  return (
    <div>
      <h1 className="text-2xl font-bold">Students &amp; invites</h1>
      <div className="mt-6 grid gap-6 md:grid-cols-2">
        <InviteForm role="student" classes={classes.map((c) => ({ id: String(c.id), name: c.name }))} />
        <CsvInviteForm />
      </div>

      <section className="mt-8">
        <h2 className="text-lg font-semibold">Students</h2>
        <ul className="mt-3 space-y-2">
          {students.map((s) => (
            <li key={String(s.id)} className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-white px-4 py-3 ring-1 ring-slate-200">
              <span className="text-sm">
                <strong>{s.name}</strong> ({s.email}) · {s.status}
                {s.examDate ? ` · exam ${formatDate(s.examDate)}` : ''}
              </span>
              {user.role === 'orgAdmin' && <StudentRowActions studentId={String(s.id)} status={s.status} />}
            </li>
          ))}
          {students.length === 0 && <li className="text-sm text-slate-500">No students yet.</li>}
        </ul>
      </section>

      <section className="mt-8">
        <h2 className="text-lg font-semibold">Pending invites</h2>
        <ul className="mt-3 space-y-2">
          {invites.filter((i) => !i.acceptedAt).map((i) => (
            <li key={String(i.id)} className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-white px-4 py-3 ring-1 ring-slate-200">
              <span className="text-sm">
                {i.email} · {i.role} · expires {formatDate(i.expiresAt)}
              </span>
              <ResendInviteButton inviteId={String(i.id)} />
            </li>
          ))}
          {invites.filter((i) => !i.acceptedAt).length === 0 && <li className="text-sm text-slate-500">No pending invites.</li>}
        </ul>
      </section>
    </div>
  )
}
