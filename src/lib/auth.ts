import { headers } from 'next/headers'
import { getPayloadClient } from './payload'

export interface SessionUser {
  id: string
  name: string
  email: string
  role: 'superAdmin' | 'orgAdmin' | 'teacher' | 'student'
  status: 'invited' | 'active' | 'suspended'
  organizationId: string | null
  organization?: { id: string; name: string; slug: string; type: string; status: string; logo?: { url?: string; cloudinarySecureUrl?: string } | string | null } | null
  examDate?: string | null
}

function normalizeUser(doc: any): SessionUser {
  const org = doc.organization
  return {
    id: String(doc.id),
    name: doc.name ?? '',
    email: doc.email ?? '',
    role: doc.role,
    status: doc.status,
    organizationId: org ? String(typeof org === 'object' ? org.id : org) : null,
    organization:
      org && typeof org === 'object'
        ? {
            id: String(org.id),
            name: org.name,
            slug: org.slug,
            type: org.type,
            status: org.status,
            logo: org.logo ?? null,
          }
        : null,
    examDate: doc.examDate ?? null,
  }
}

/** Authenticate the current request from its Payload JWT cookie. Returns null when signed out. */
export async function getSessionUser(headerList?: Headers): Promise<SessionUser | null> {
  const payload = await getPayloadClient()
  const hdrs = headerList ?? (await headers())
  const { user } = await payload.auth({ headers: hdrs })
  if (!user) return null
  const doc = await payload.findByID({
    collection: 'users',
    id: user.id,
    depth: 2,
    overrideAccess: true,
  }).catch(() => null)
  if (!doc) return null
  return normalizeUser(doc)
}

export const logoUrl = (org: SessionUser['organization']): string | null => {
  if (!org?.logo || typeof org.logo === 'string') return null
  return org.logo.cloudinarySecureUrl ?? org.logo.url ?? null
}
