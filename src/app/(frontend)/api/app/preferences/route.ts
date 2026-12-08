import { NextResponse, type NextRequest } from 'next/server'

import { getSessionUser } from '@/lib/auth'
import { getPayloadClient } from '@/lib/payload'
import { uiPreferencesSchema } from '@/lib/validation'

import { mergeUiPreferences } from './merge'

/**
 * GET + PATCH /api/app/preferences — the signed-in user's own UI
 * preferences only (`tourSeen`, `onboardingDismissed`), persisted on
 * the users collection's `uiPreferences` JSON field.
 *
 * Ownership is enforced server-side from the session user: the route
 * takes no id parameter of any kind, and it loads and writes only
 * the session user's own row (via overrideAccess, so the field-level
 * owner rule never leaks another user's row into the read). There is
 * therefore no id to mismatch — a request can never read or write
 * another user's preferences through this route. Unauthenticated
 * requests get 401. PATCH bodies are validated with the strict
 * `uiPreferencesSchema` (unknown keys rejected, 400) and merged with
 * the stored value, so a partial patch never clears the other key.
 */
export async function GET(request: NextRequest) {
  const user = await getSessionUser(request.headers)
  if (!user) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 })
  const payload = await getPayloadClient()
  const doc: any = await payload
    .findByID({ collection: 'users', id: user.id, depth: 0, overrideAccess: true })
    .catch(() => null)
  if (!doc) return NextResponse.json({ error: 'User not found.' }, { status: 404 })
  return NextResponse.json(mergeUiPreferences(doc.uiPreferences, {}))
}

export async function PATCH(request: NextRequest) {
  const user = await getSessionUser(request.headers)
  if (!user) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 })
  const body = await request.json().catch(() => null)
  const parsed = uiPreferencesSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues.map((i) => i.message).join('; ') }, { status: 400 })
  }
  const payload = await getPayloadClient()
  const doc: any = await payload
    .findByID({ collection: 'users', id: user.id, depth: 0, overrideAccess: true })
    .catch(() => null)
  if (!doc) return NextResponse.json({ error: 'User not found.' }, { status: 404 })
  const merged = mergeUiPreferences(doc.uiPreferences, parsed.data)
  await payload.update({
    collection: 'users',
    id: user.id,
    data: { uiPreferences: merged },
    overrideAccess: true,
  })
  return NextResponse.json(merged)
}
