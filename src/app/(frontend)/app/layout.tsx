import { redirect } from 'next/navigation'
import { MobileNav } from '@/components/MobileNav'
import { SignOutButton } from '@/components/SignOutButton'
import { getSessionUser, logoUrl } from '@/lib/auth'
import { getLiveGrants } from '@/lib/grants'
import { getPayloadClient } from '@/lib/payload'

export const dynamic = 'force-dynamic'


const NAV = [
  { href: '/app', label: 'Dashboard' },
  { href: '/app/practice/new', label: 'Practice' },
  { href: '/app/mistakes', label: 'Mistake log' },
  { href: '/app/library', label: 'Resource library' },
  { href: '/app/study', label: 'Study library' },
  { href: '/app/bookmarks', label: 'Bookmarks' },
  { href: '/app/profile', label: 'Profile' },
]

export default async function StudentLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser()
  if (!user) redirect('/login?next=/app')
  if (user.role !== 'student') redirect(user.role === 'superAdmin' ? '/admin' : '/portal')
  const logo = logoUrl(user.organization)
  // Expired / not-yet-started grants block the student app with a
  // friendly message instead of an empty library.
  const payload = await getPayloadClient()
  const grants = user.organizationId ? await getLiveGrants(payload, user.organizationId) : []
  const grantBlocked = grants.length === 0

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <aside className="w-full shrink-0 bg-slate-900 px-4 py-6 text-white md:w-60">
        <div className="flex items-center gap-3">
          {logo && <img src={logo} alt="" className="h-10 w-10 rounded bg-white object-contain" />}
          <div>
            <p className="font-semibold leading-tight">{user.organization?.name ?? 'Elite Exam Prep'}</p>
            <p className="text-xs text-slate-400">Student app</p>
          </div>
        </div>
        <MobileNav items={NAV} />
        <p className="mt-4 text-xs text-slate-400 md:mt-8">Signed in as {user.name} ({user.email})</p>
        <div className="mt-2"><SignOutButton /></div>
      </aside>
      <main className="min-w-0 flex-1 px-4 py-6 md:px-6 md:py-8">
        {grantBlocked ? (
          <div className="max-w-xl rounded-lg bg-white p-5 ring-1 ring-slate-200">
            <h1 className="text-2xl font-bold">Your exam access has ended</h1>
            <p className="mt-2 text-slate-600">
              Your organization does not have live exam access right now — the grant may have expired or not
              started yet. Your past attempts and progress are kept. Please contact your teacher to renew access.
            </p>
          </div>
        ) : (
          children
        )}
      </main>
    </div>
  )
}
