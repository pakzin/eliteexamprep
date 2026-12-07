import type { Access, PayloadRequest, Where } from 'payload'
import { idOf, type Actor, type Role } from '../lib/access-rules'

export function actorFromReq(req: PayloadRequest): Actor | null {
  const user = req.user as unknown as
    | { id?: unknown; role?: Role; organization?: unknown; status?: Actor['status'] }
    | null
    | undefined
  if (!user) return null
  return {
    id: String(user.id),
    role: user.role ?? 'student',
    organizationId: idOf(user.organization),
    status: user.status,
  }
}

export const isSuperAdminReq = (req: PayloadRequest): boolean =>
  (req.user as { role?: string } | undefined)?.role === 'superAdmin'

export const roleOf = (req: PayloadRequest): Role | null =>
  ((req.user as { role?: Role } | undefined)?.role ?? null)

/** Org-scoped `Where` for collections carrying an `organization` relationship. */
export const orgScopedAccess: Access = ({ req }) => {
  const actor = actorFromReq(req)
  if (!actor) return false
  if (actor.role === 'superAdmin') return true
  if (!actor.organizationId) return false
  return { organization: { equals: actor.organizationId } } as Where
}

export const superAdminOnly: Access = ({ req }) => isSuperAdminReq(req)

/** Readable by any signed-in user; writes are superAdmin-only. */
export const readAnySignedIn: Access = ({ req }) => Boolean(req.user)
