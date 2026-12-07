import { redirect } from 'next/navigation'
import { MobileNav } from '@/components/MobileNav'
import { SignOutButton } from '@/components/SignOutButton'
import { getSessionUser, logoUrl } from '@/lib/auth'

export const dynamic = 'force-dynamic'


export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser()
  if (!user) redirect('/login?next=/portal')
  if (user.role === 'student') redirect('/app')
  if (user.role === 'superAdmin') redirect('/admin')
  const logo = logoUrl(user.organization)
  const isInstitute = user.organization?.type === 'institute'

  const nav = [
    { href: '/portal', label: 'Dashboard' },
    ...(isInstitute && user.role === 'orgAdmin' ? [{ href: '/portal/teachers', label: 'Teachers' }] : []),
    { href: '/portal/classes', label: 'Classes' },
    { href: '/portal/content', label: 'Study content' },
    { href: '/portal/students', label: 'Students & invites' },
    { href: '/portal/progress', label: 'Class progress' },
    { href: '/portal/assignments', label: 'Assignments' },
    { href: '/portal/audit', label: 'Audit log' },
  ]

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <aside className="w-full shrink-0 bg-indigo-950 px-4 py-6 text-white md:w-60">
        <div className="flex items-center gap-3">
          {logo && <img src={logo} alt="" className="h-10 w-10 rounded bg-white object-contain" />}
          <div>
            <p className="font-semibold leading-tight">{user.organization?.name ?? 'Elite Exam Prep'}</p>
            <p className="text-xs text-indigo-300">
              {isInstitute ? 'Institute portal' : 'Independent teacher portal'} · {user.role === 'orgAdmin' ? 'Admin' : 'Teacher'}
            </p>
          </div>
        </div>
        <MobileNav items={nav} />
        <p className="mt-4 text-xs text-indigo-300 md:mt-8">Signed in as {user.name} ({user.email})</p>
        <div className="mt-2"><SignOutButton className="text-xs text-indigo-200 underline" /></div>
      </aside>
      <main className="min-w-0 flex-1 px-4 py-6 md:px-6 md:py-8">{children}</main>
    </div>
  )
}
