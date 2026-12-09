import { redirect } from 'next/navigation'
import { AppShell, type PaletteItem, type ShellNavItem, type ShellNotification } from '@/components/app/AppShell'
import { WelcomeTourGate } from '@/components/account-welcome-tour'
import { getSessionUser, logoUrl } from '@/lib/auth'
import { formatDate } from '@/lib/format-date'
import { getPayloadClient } from '@/lib/payload'
import { flattenNavItems } from '@/lib/nav'

export const dynamic = 'force-dynamic'

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser()
  if (!user) redirect('/login?next=/portal')
  if (user.role === 'student') redirect('/app')
  if (user.role === 'superAdmin') redirect('/admin')
  const logo = logoUrl(user.organization)
  const isInstitute = user.organization?.type === 'institute'

  const manageChildren: ShellNavItem[] = [
    ...(isInstitute && user.role === 'orgAdmin'
      ? [{ href: '/portal/teachers', label: 'Teachers', icon: 'teachers' as const }]
      : []),
    ...(user.role === 'orgAdmin' ? [{ href: '/portal/invites', label: 'Invites', icon: 'invites' as const }] : []),
    ...(user.role === 'orgAdmin' ? [{ href: '/portal/audit', label: 'Audit log', icon: 'audit' as const }] : []),
    ...(user.role === 'orgAdmin' ? [{ href: '/portal/settings', label: 'Settings', icon: 'settings' as const }] : []),
  ]

  const nav: ShellNavItem[] = [
    { href: '/portal', label: 'Overview', icon: 'attention' },
    {
      href: '/portal/classes',
      label: 'Classes',
      icon: 'classes',
      children: [
        { href: '/portal/classes', label: 'Classes', icon: 'classes' },
        { href: '/portal/students', label: 'Students', icon: 'students' },
      ],
    },
    {
      href: '/portal/assignments',
      label: 'Teaching',
      icon: 'assignments',
      children: [
        { href: '/portal/assignments', label: 'Assignments', icon: 'assignments' },
        { href: '/portal/progress', label: 'Progress', icon: 'progress' },
        { href: '/portal/content', label: 'Content', icon: 'content' },
      ],
    },
    ...(manageChildren.length > 0
      ? [
          {
            href: manageChildren[0].href,
            label: 'Manage',
            icon: 'settings' as const,
            children: manageChildren,
          },
        ]
      : []),
  ]

  const notifications: ShellNotification[] = []
  const palette: PaletteItem[] = flattenNavItems(nav).map((n) => ({
    id: `nav-${n.label}-${n.href}`,
    label: n.label,
    href: n.href,
    group: 'Navigation',
  }))

  if (user.organizationId) {
    const payload = await getPayloadClient()
    const allInvites: any[] = (
      await payload.find({
        collection: 'invites',
        where: { organization: { equals: user.organizationId } },
        limit: 100,
        depth: 0,
        overrideAccess: true,
      })
    ).docs
    // Invites have no status field: pending means unaccepted and unexpired.
    const pending = allInvites.filter((i) => !i.acceptedAt && new Date(i.expiresAt).getTime() > Date.now())
    if (pending.length > 0) {
      notifications.push({
        id: 'invites',
        title: `${pending.length} pending invite${pending.length === 1 ? '' : 's'}`,
        detail: 'Students waiting to join.',
        href: '/portal/students',
      })
    }
    const grants: any[] = (
      await payload.find({
        collection: 'examAccess',
        where: { organization: { equals: user.organizationId } },
        limit: 100,
        depth: 0,
        overrideAccess: true,
      })
    ).docs
    const expiring = grants.filter((g) => {
      const end = new Date(g.endDate).getTime()
      return g.isActive && end >= Date.now() && end <= Date.now() + 30 * 24 * 60 * 60 * 1000
    })
    if (expiring.length > 0) {
      notifications.push({
        id: 'grants',
        title: `${expiring.length} grant${expiring.length === 1 ? '' : 's'} expiring soon`,
        detail: `Earliest expiry ${formatDate(expiring[0].endDate)}. Contact Elite Exam Prep to renew.`,
        href: '/portal',
      })
    }
    const students: any[] = (
      await payload.find({
        collection: 'users',
        where: {
          and: [{ organization: { equals: user.organizationId } }, { role: { equals: 'student' } }],
        },
        limit: 100,
        depth: 0,
        overrideAccess: true,
      })
    ).docs
    for (const s of students) {
      palette.push({
        id: `student-${String(s.id)}`,
        label: s.name ?? s.email,
        href: `/portal/students/${String(s.id)}`,
        group: 'People',
        keywords: s.email ?? '',
      })
    }
    const topics: any[] = (
      await payload.find({ collection: 'topics', limit: 100, depth: 1, overrideAccess: true })
    ).docs
    for (const t of topics) {
      palette.push({
        id: `topic-${String(t.id)}`,
        label: `Assign ${t.name ?? 'topic'}`,
        href: '/portal/assignments',
        group: 'Topics',
        keywords: typeof t.subject === 'object' ? (t.subject?.name ?? '') : '',
      })
    }
    const classes: any[] = (
      await payload.find({
        collection: 'classes',
        where: { organization: { equals: user.organizationId } },
        limit: 50,
        depth: 0,
        overrideAccess: true,
      })
    ).docs
    for (const c of classes) {
      palette.push({
        id: `class-${String(c.id)}`,
        label: `Class: ${c.name ?? 'Class'}`,
        href: `/portal/classes/${String(c.id)}`,
        group: 'Classes',
      })
    }
  }

  return (
    <AppShell
      nav={nav}
      bottomNav={[]}
      variant="portal"
      orgName={user.organization?.name ?? 'Elite Exam Prep'}
      orgSubtitle={`${isInstitute ? 'Institute portal' : 'Independent teacher portal'} · ${user.role === 'orgAdmin' ? 'Admin' : 'Teacher'}`}
      logoUrl={logo}
      userName={user.name}
      userEmail={user.email}
      notifications={notifications}
      paletteItems={palette}
      profileHref="/portal/settings"
    >
      <WelcomeTourGate userId={user.id} role={user.role} userName={user.name} />
      {children}
    </AppShell>
  )
}
