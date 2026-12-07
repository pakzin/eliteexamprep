import type { CollectionConfig, Where } from 'payload'
import { actorFromReq, isSuperAdminReq } from './helpers'

/**
 * Operations collections: rate-limit counters and the audit log.
 *
 * `rateLimits` is the Postgres backing store for src/lib/rate-limit.ts
 * (one row per key, fixed windows). It is never read or written
 * through the REST API — only the server routes with overrideAccess.
 *
 * `auditLogs` is append-only in practice: no update/delete access
 * for anyone, entries are written by Payload hooks (see
 * src/lib/audit.ts). A superAdmin sees everything; an orgAdmin sees
 * their own organization's entries.
 */

export const RateLimits: CollectionConfig = {
  slug: 'rateLimits',
  admin: { useAsTitle: 'key', group: 'Operations', defaultColumns: ['key', 'count', 'windowStart'] },
  fields: [
    { name: 'key', type: 'text', required: true, unique: true },
    { name: 'windowStart', type: 'date', required: true },
    { name: 'count', type: 'number', required: true, defaultValue: 0, min: 0 },
  ],
  access: {
    read: ({ req }) => isSuperAdminReq(req),
    create: () => false,
    update: () => false,
    delete: () => false,
  },
}

export const AuditLogs: CollectionConfig = {
  slug: 'auditLogs',
  admin: {
    useAsTitle: 'action',
    group: 'Operations',
    defaultColumns: ['action', 'actor', 'organization', 'targetType', 'createdAt'],
  },
  fields: [
    { name: 'actor', type: 'relationship', relationTo: 'users' },
    {
      name: 'actorRole',
      type: 'select',
      options: ['superAdmin', 'orgAdmin', 'teacher', 'student'],
    },
    { name: 'organization', type: 'relationship', relationTo: 'organizations' },
    { name: 'action', type: 'text', required: true },
    { name: 'targetType', type: 'text', required: true },
    { name: 'targetId', type: 'text', required: true },
    { name: 'before', type: 'json' },
    { name: 'after', type: 'json' },
    { name: 'ip', type: 'text' },
  ],
  access: {
    read: ({ req }) => {
      const actor = actorFromReq(req)
      if (!actor) return false
      if (actor.role === 'superAdmin') return true
      if (actor.role === 'orgAdmin' && actor.organizationId) {
        return { organization: { equals: actor.organizationId } } as Where
      }
      return false
    },
    create: () => false,
    update: () => false,
    delete: () => false,
  },
}
