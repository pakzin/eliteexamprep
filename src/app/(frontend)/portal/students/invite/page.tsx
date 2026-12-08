import Link from 'next/link'

import { PageHeader } from '@/components/app/PageHeader'
import { CsvInviteSingleDialog } from '@/components/portal/csv-invite-single-dialog'
import { CsvInviteWizard } from '@/components/portal/csv-invite-wizard'
import { getSessionUser } from '@/lib/auth'
import { getPayloadClient } from '@/lib/payload'

export const dynamic = 'force-dynamic'

/** /portal/students/invite — CSV invite wizard (single invites via Dialog). */
export default async function InviteStudentsPage() {
  const user = await getSessionUser()
  if (!user || !user.organizationId) return null
  const payload = await getPayloadClient()

  const classWhere: Record<string, unknown> = { organization: { equals: user.organizationId } }
  if (user.role === 'teacher') classWhere.teachers = { contains: user.id }
  const classes: any[] = (
    await payload.find({ collection: 'classes', where: classWhere as never, limit: 100, depth: 0, overrideAccess: true })
  ).docs

  return (
    <div>
      <PageHeader
        title="Invite students"
        description="Upload a CSV, check every row, then send the invites. Invites expire in 7 days and are limited to 5 CSV uploads per hour per organization."
        breadcrumbs={[
          { label: 'Students', href: '/portal/students' },
          { label: 'Invite students' },
        ]}
        action={<CsvInviteSingleDialog classes={classes.map((c) => ({ id: String(c.id), name: c.name }))} />}
      />
      <CsvInviteWizard classes={classes.map((c) => ({ id: String(c.id), name: c.name }))} />
      <p className="mt-6 text-sm">
        <Link href="/portal/students" className="text-primary underline-offset-4 hover:underline">
          Back to Students &amp; invites
        </Link>
      </p>
    </div>
  )
}
