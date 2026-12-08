import Link from 'next/link'
import { ClassForm } from '@/components/ClassForm'
import { getSessionUser } from '@/lib/auth'
import { getPayloadClient } from '@/lib/payload'
import { idOf } from '@/lib/access-rules'

export const dynamic = 'force-dynamic'


export default async function ClassesPage() {
  const user = await getSessionUser()
  if (!user || !user.organizationId) return null
  const payload = await getPayloadClient()

  const classWhere: Record<string, unknown> = { organization: { equals: user.organizationId } }
  if (user.role === 'teacher') classWhere.teachers = { contains: user.id }
  const classes: any[] = (
    await payload.find({ collection: 'classes', where: classWhere as never, limit: 100, depth: 1, overrideAccess: true })
  ).docs

  const teachers: any[] = (
    await payload.find({
      collection: 'users',
      where: {
        and: [{ organization: { equals: user.organizationId } }, { role: { in: ['teacher', 'orgAdmin'] } }],
      },
      limit: 100,
      depth: 0,
      overrideAccess: true,
    })
  ).docs

  const grants: any[] = (
    await payload.find({
      collection: 'examAccess',
      where: { organization: { equals: user.organizationId } },
      limit: 100,
      depth: 1,
      overrideAccess: true,
    })
  ).docs

  return (
    <div>
      <h1 className="text-2xl font-bold">Classes</h1>
      <div className="mt-6 grid gap-6 md:grid-cols-2">
        {user.role === 'orgAdmin' ? (
          <ClassForm
            organizationId={user.organizationId}
            teachers={teachers.map((t) => ({ id: String(t.id), name: t.name }))}
            grants={grants.map((g) => ({
              id: String(g.id),
              label: `${typeof g.subject === 'object' ? g.subject?.name : ''} · ${typeof g.board === 'object' ? g.board?.name : ''} (${g.seatLimit} seats)`,
            }))}
          />
        ) : (
          <p className="text-muted-foreground text-sm">Only organization admins create classes. You can see the classes assigned to you below.</p>
        )}
        <div className="rounded-lg border bg-card p-4">
          <h3 className="font-medium">Classes</h3>
          <ul className="mt-2 space-y-3 text-sm">
            {classes.map((c) => (
              <li key={String(c.id)}>
                <Link
                  href={`/portal/classes/${String(c.id)}`}
                  className="font-medium underline-offset-4 hover:underline"
                >
                  {c.name}
                </Link>
                <p className="text-muted-foreground">
                  Teachers: {(c.teachers ?? []).map((t: unknown) => (typeof t === 'object' ? (t as { name?: string })?.name : idOf(t))).join(', ') || 'None'} ·{' '}
                  Students: {(c.students ?? []).length}
                  {c.examAccess ? ` · Exam access: ${typeof c.examAccess === 'object' ? (c.examAccess as { subject?: { name?: string } })?.subject?.name ?? '' : ''}` : ''}
                </p>
              </li>
            ))}
            {classes.length === 0 && <li className="text-muted-foreground">No classes yet.</li>}
          </ul>
        </div>
      </div>
    </div>
  )
}
