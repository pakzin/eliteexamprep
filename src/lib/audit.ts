/**
 * Audit logging — best-effort, never breaks the operation it logs.
 * Entries are written from Payload afterChange/afterDelete hooks
 * with overrideAccess; the collection itself is read-only in the
 * admin panel and has no delete access at all.
 */

export const AUDIT_ACTIONS = [
  'grant.created',
  'grant.updated',
  'grant.deleted',
  'invite.sent',
  'invite.resent',
  'invite.accepted',
  'invite.revoked',
  'user.roleChanged',
  'user.deactivated',
  'user.reactivated',
  'user.deleted',
  'class.created',
  'class.updated',
  'class.deleted',
  'content.published',
  'organization.created',
  'organization.updated',
  'organization.suspended',
  'organization.reactivated',
  'organization.deleted',
] as const

export type AuditAction = (typeof AUDIT_ACTIONS)[number]

export function auditDiff(
  before: unknown,
  after: unknown,
): { before: unknown; after: unknown } {
  return { before: before ?? null, after: after ?? null }
}

export async function writeAuditLog(
  payload: {
    create: (args: unknown) => Promise<unknown>
  },
  entry: {
    actorId?: string | null
    actorRole?: string | null
    organizationId?: string | null
    action: AuditAction | string
    targetType: string
    targetId: string
    before?: unknown
    after?: unknown
    ip?: string | null
  },
): Promise<void> {
  try {
    await payload.create({
      collection: 'auditLogs',
      data: {
        actor: entry.actorId ?? null,
        actorRole: entry.actorRole ?? null,
        organization: entry.organizationId ?? null,
        action: entry.action,
        targetType: entry.targetType,
        targetId: entry.targetId,
        before: entry.before ?? null,
        after: entry.after ?? null,
        ip: entry.ip ?? null,
      },
      overrideAccess: true,
    } as never)
  } catch (e) {
    // Audit logging must never fail the user's action.
    console.warn('[audit] Failed to write audit log:', e instanceof Error ? e.message : e)
  }
}

export function auditIp(req: { headers?: { get?: (name: string) => string | null } }): string | null {
  try {
    const forwarded = req.headers?.get?.('x-forwarded-for')
    if (forwarded) return forwarded.split(',')[0].trim()
  } catch {
    // ignore
  }
  return null
}

/**
 * Who performed the write, for audit rows (Sprint 4).
 *
 * REST/admin writes arrive with `req.user` and headers. Local API
 * writes from app routes have neither: the route passes its session
 * user through the `context` option (see `auditContextOption`), which
 * Payload merges into `req.context` for the hooks. `req.user` wins
 * when present; context is only a fallback, so a forged context
 * value can never override a real session. Seed and system writes
 * pass neither, and honestly stay NULL — the API cannot provide
 * values it does not have.
 */
export type AuditContextValue = {
  actorId: string | null
  actorRole: string | null
  ip: string | null
}

export function auditContext(req: {
  user?: { id?: string | number; role?: string | null } | null
  headers?: { get?: (name: string) => string | null }
  context?: Record<string, unknown> | null
}): AuditContextValue {
  const context = req.context ?? {}
  const contextActorId = context['auditActorId']
  const contextActorRole = context['auditActorRole']
  const contextIp = context['auditIp']
  return {
    actorId: req.user?.id
      ? String(req.user.id)
      : typeof contextActorId === 'string' && contextActorId
        ? contextActorId
        : null,
    actorRole:
      req.user?.role ?? (typeof contextActorRole === 'string' ? contextActorRole : null),
    ip: auditIp(req) ?? (typeof contextIp === 'string' ? contextIp : null),
  }
}

/**
 * Build the Local API `context` option for a write route, from the
 * route's already-authenticated session user and request headers.
 * Returns `{ context: {...} }` to spread into the payload call.
 */
export function auditContextOption(
  user: { id?: string | number; role?: string | null } | null | undefined,
  headers: { get?: (name: string) => string | null } | undefined,
): { context: Record<string, unknown> } {
  const forwarded = headers?.get?.('x-forwarded-for')
  return {
    context: {
      auditActorId: user?.id ? String(user.id) : null,
      auditActorRole: user?.role ?? null,
      auditIp: forwarded ? forwarded.split(',')[0].trim() : null,
    },
  }
}
