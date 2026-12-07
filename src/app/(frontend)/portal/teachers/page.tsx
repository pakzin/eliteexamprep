import { redirect } from 'next/navigation'
import { InviteForm } from '@/components/InviteForms'
import { getSessionUser } from '@/lib/auth'
import { getPayloadClient } from '@/lib/payload'

export const dynamic = 'force-dynamic'


export default async function TeachersPage() {
  const user = await getSessionUser()
  if (!user || !user.organizationId) return null
  // Independent teachers have no Teachers section: the teacher manages
  // everything directly and is the organization's only staff user.
  if (user.organization?.type !== 'institute') redirect('/portal')

  const payload = await getPayloadClient()
  const teachers: any[] = (
    await payload.find({
      collection: 'users',
      where: {
        and: [
          { organization: { equals: user.organizationId } },
          { role: { in: ['teacher', 'orgAdmin'] } },
        ],
      },
      limit: 100,
      depth: 0,
      overrideAccess: true,
    })
  ).docs
  const classes: any[] = (
    await payload.find({
      collection: 'classes',
      where: { organization: { equals: user.organizationId } },
      limit: 100,
      depth: 0,
      overrideAccess: true,
    })
  ).docs

  // Only an organization admin can invite teachers (enforced by the
  // invite route); teachers see the staff list read-only instead of a
  // form that would always be rejected.
  const canInviteTeachers = user.role === 'orgAdmin'

  return (
    <div>
      <h1 className="text-2xl font-bold">Teachers</h1>
      <p className="mt-1 text-sm text-slate-600">Invite teachers and assign them to classes from the Classes page.</p>
      <div className="mt-6 grid gap-6 md:grid-cols-2">
        {canInviteTeachers ? (
          <InviteForm role="teacher" classes={[]} />
        ) : (
          <p className="rounded-lg bg-white p-4 text-sm text-slate-600 ring-1 ring-slate-200">
            Only an organization admin can invite teachers. Ask your institute manager to invite a new teacher.
          </p>
        )}
        <div className="rounded-lg bg-white p-4 ring-1 ring-slate-200">
          <h3 className="font-medium">Staff in this organization</h3>
          <ul className="mt-2 space-y-2 text-sm">
            {teachers.map((t) => (
              <li key={String(t.id)}>
                {t.name} ({t.email}) · {t.role} · {t.status}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-slate-500">{classes.length} class{classes.length === 1 ? '' : 'es'} in this organization.</p>
        </div>
      </div>
    </div>
  )
}
