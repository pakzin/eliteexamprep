import { ProfileForm } from '@/components/ProfileForm'
import { getSessionUser } from '@/lib/auth'

export const dynamic = 'force-dynamic'


export default async function ProfilePage() {
  const user = await getSessionUser()
  if (!user) return null
  return (
    <div>
      <h1 className="text-2xl font-bold">Profile</h1>
      <p className="mt-1 text-sm text-muted-foreground">{user.email} · {user.role} · {user.organization?.name}</p>
      <ProfileForm initialName={user.name} initialExamDate={user.examDate ? user.examDate.slice(0, 10) : null} />
    </div>
  )
}
