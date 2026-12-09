import { redirect } from 'next/navigation'
import { AppShell, type PaletteItem, type ShellNavItem, type ShellNotification } from '@/components/app/AppShell'
import { WelcomeTourGate } from '@/components/account-welcome-tour'
import { getSessionUser, logoUrl } from '@/lib/auth'
import { formatDate } from '@/lib/format-date'
import { getLiveGrants } from '@/lib/grants'
import { flattenNavItems } from '@/lib/nav'
import { getPayloadClient } from '@/lib/payload'
import { dueReviewCount } from '@/lib/sessions'
import { idOf } from '@/lib/access-rules'

export const dynamic = 'force-dynamic'

const NAV: ShellNavItem[] = [
  { href: '/app', label: 'Today', icon: 'home' },
  {
    href: '/app/study',
    label: 'Learn',
    icon: 'study',
    children: [
      { href: '/app/study', label: 'Study', icon: 'study' },
      { href: '/app/library', label: 'Library', icon: 'library' },
    ],
  },
  {
    href: '/app/practice/new',
    label: 'Practice',
    icon: 'practice',
    activePrefixes: ['/app/practice'],
    children: [
      { href: '/app/practice/new', label: 'New session', icon: 'practice' },
      { href: '/app/mistakes', label: 'Mistakes', icon: 'mistakes' },
      { href: '/app/bookmarks', label: 'Bookmarks', icon: 'bookmarks' },
    ],
  },
  { href: '/app/tutor', label: 'Tutor', icon: 'tutor' },
  { href: '/app/profile', label: 'Profile', icon: 'profile' },
]

const BOTTOM_NAV: ShellNavItem[] = NAV

export default async function StudentLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser()
  if (!user) redirect('/login?next=/app')
  if (user.role !== 'student') redirect(user.role === 'superAdmin' ? '/admin' : '/portal')
  const logo = logoUrl(user.organization)
  const payload = await getPayloadClient()
  const grants = user.organizationId ? await getLiveGrants(payload, user.organizationId) : []
  const grantBlocked = grants.length === 0

  const notifications: ShellNotification[] = []
  const palette: PaletteItem[] = flattenNavItems(NAV).map((n) => ({
    id: `nav-${n.label}-${n.href}`,
    label: n.label,
    href: n.href,
    group: 'Navigation',
  }))

  if (!grantBlocked && user.organizationId) {
    const due = await dueReviewCount(payload, user.id)
    if (due > 0) {
      notifications.push({
        id: 'reviews',
        title: `${due} review${due === 1 ? '' : 's'} due`,
        detail: 'Spaced review keeps what you got wrong fresh.',
        href: '/app/practice/new',
      })
    }
    const classes: any[] = (
      await payload.find({
        collection: 'classes',
        where: { and: [{ organization: { equals: user.organizationId } }, { students: { contains: user.id } }] },
        limit: 20,
        depth: 0,
        overrideAccess: true,
      })
    ).docs
    if (classes.length > 0) {
      const classIds = classes.map((c) => String(c.id))
      const assignments: any[] = (
        await payload.find({
          collection: 'assignments',
          where: { and: [{ class: { in: classIds } }, { status: { equals: 'active' } }] },
          sort: 'dueAt',
          limit: 20,
          depth: 0,
          overrideAccess: true,
        })
      ).docs
      const upcoming = assignments.filter((a) => a.dueAt && new Date(a.dueAt).getTime() >= Date.now())
      if (upcoming.length > 0) {
        const nearest = upcoming[0]
        notifications.push({
          id: 'assignments',
          title: `${upcoming.length} assignment${upcoming.length === 1 ? '' : 's'} from your teacher`,
          detail: `Nearest due ${formatDate(nearest.dueAt)}: ${nearest.title}`,
          href: '/app',
        })
      }
    }
    // Cmd+K topics, limited to subjects with a live grant.
    const subjectIds = [...new Set(grants.map((g) => g.subjectId))]
    if (subjectIds.length > 0) {
      const topics: any[] = (
        await payload.find({
          collection: 'topics',
          where: { subject: { in: subjectIds } },
          limit: 100,
          depth: 1,
          overrideAccess: true,
        })
      ).docs
      for (const t of topics) {
        palette.push({
          id: `topic-${String(t.id)}`,
          label: `Practise ${t.name ?? 'topic'}`,
          href: `/app/practice/new?topics=${encodeURIComponent(String(t.id))}`,
          group: 'Topics',
          keywords: typeof t.subject === 'object' ? (t.subject?.name ?? '') : '',
        })
      }
    }
  }

  return (
    <AppShell
      nav={NAV}
      bottomNav={BOTTOM_NAV}
      variant="student"
      orgName={user.organization?.name ?? 'Elite Exam Prep'}
      orgSubtitle="Student app"
      logoUrl={logo}
      userName={user.name}
      userEmail={user.email}
      notifications={notifications}
      paletteItems={palette}
      profileHref="/app/profile"
    >
      <WelcomeTourGate userId={user.id} role={user.role} userName={user.name} />
      {grantBlocked ? (
        <div className="max-w-xl rounded-xl border bg-card p-5">
          <h1 className="text-2xl font-bold">Your exam access has ended</h1>
          <p className="text-muted-foreground mt-2 text-sm">
            Your organization does not have live exam access right now — the grant may have expired or not started
            yet. Your past attempts and progress are kept. Please contact your teacher to renew access.
          </p>
        </div>
      ) : (
        children
      )}
    </AppShell>
  )
}
