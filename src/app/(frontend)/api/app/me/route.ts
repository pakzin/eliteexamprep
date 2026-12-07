import { NextResponse, type NextRequest } from 'next/server'
import { getSessionUser, logoUrl } from '@/lib/auth'
import { getPayloadClient } from '@/lib/payload'
import { updateProfileSchema } from '@/lib/validation'

export async function GET(request: NextRequest) {
  const user = await getSessionUser(request.headers)
  if (!user) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 })
  return NextResponse.json({ ...user, logoUrl: logoUrl(user.organization) })
}

export async function PATCH(request: NextRequest) {
  const user = await getSessionUser(request.headers)
  if (!user) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 })
  const body = await request.json().catch(() => null)
  const parsed = updateProfileSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues.map((i) => i.message).join('; ') }, { status: 400 })
  }
  const payload = await getPayloadClient()
  await payload.update({
    collection: 'users',
    id: user.id,
    data: { name: parsed.data.name, examDate: parsed.data.examDate ?? null },
    overrideAccess: true,
  })
  return NextResponse.json({ ok: true })
}
