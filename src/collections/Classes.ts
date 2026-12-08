import type { CollectionConfig, Where } from 'payload'
import { auditIp, writeAuditLog } from '../lib/audit'
import { idOf } from '../lib/access-rules'
import { actorFromReq, isSuperAdminReq } from './helpers'

export const Classes: CollectionConfig = {
  slug: 'classes',
  admin: { useAsTitle: 'name', defaultColumns: ['name', 'organization', 'teachers', 'examAccess'], group: 'Access' },
  fields: [
    { name: 'organization', type: 'relationship', relationTo: 'organizations', required: true },
    { name: 'name', type: 'text', required: true },
    {
      name: 'teachers',
      type: 'relationship',
      relationTo: 'users',
      hasMany: true,
      admin: { description: 'Teachers assigned to this class. For an independent teacher this is just the orgAdmin.' },
      filterOptions: ({ data }) => {
        const orgId = idOf((data as { organization?: unknown } | undefined)?.organization)
        return orgId ? ({ and: [{ organization: { equals: orgId } }, { role: { in: ['teacher', 'orgAdmin'] } }] } as Where) : true
      },
    },
    {
      name: 'students',
      type: 'relationship',
      relationTo: 'users',
      hasMany: true,
      filterOptions: ({ data }) => {
        const orgId = idOf((data as { organization?: unknown } | undefined)?.organization)
        return orgId ? ({ and: [{ organization: { equals: orgId } }, { role: { equals: 'student' } }] } as Where) : true
      },
    },
    {
      name: 'examAccess',
      type: 'relationship',
      relationTo: 'examAccess',
      admin: { description: 'The exam-access grant this class practises under (linked examAccess).' },
    },
  ],
  hooks: {
    // Audit trail for class creation/updates (Phase 5; only
    // class.deleted existed before). Snapshots carry the name only
    // — matching the delete hook — to avoid logging large
    // teacher/student arrays. Deadlock-safe: the organization
    // referenced here still exists, unlike organization.deleted.
    afterChange: [
      async ({ doc, previousDoc, operation, req }: any) => {
        await writeAuditLog(req.payload, {
          actorId: req.user?.id ? String(req.user.id) : null,
          actorRole: req.user?.role ?? null,
          organizationId: idOf(doc?.organization),
          action: operation === 'create' ? 'class.created' : 'class.updated',
          targetType: 'classes',
          targetId: String(doc.id),
          before: previousDoc ? { name: previousDoc.name } : null,
          after: { name: doc.name },
          ip: auditIp(req),
        })
        return doc
      },
    ],
    afterDelete: [
      async ({ doc, req }: any) => {
        await writeAuditLog(req.payload, {
          actorId: req.user?.id ? String(req.user.id) : null,
          actorRole: req.user?.role ?? null,
          organizationId: idOf(doc?.organization),
          action: 'class.deleted',
          targetType: 'classes',
          targetId: String(doc.id),
          before: { name: doc.name },
          after: null,
          ip: auditIp(req),
        })
        return doc
      },
    ],
  },
  access: {
    read: async ({ req }) => {
      const actor = actorFromReq(req)
      if (!actor) return false
      if (actor.role === 'superAdmin' || actor.role === 'orgAdmin') {
        if (!actor.organizationId) return actor.role === 'superAdmin'
        return { organization: { equals: actor.organizationId } } as Where
      }
      if (actor.role === 'teacher' && actor.organizationId) {
        return {
          and: [{ organization: { equals: actor.organizationId } }, { teachers: { contains: actor.id } }],
        } as Where
      }
      if (actor.role === 'student' && actor.organizationId) {
        return {
          and: [{ organization: { equals: actor.organizationId } }, { students: { contains: actor.id } }],
        } as Where
      }
      return false
    },
    create: ({ req, data }) => {
      const actor = actorFromReq(req)
      if (!actor) return false
      if (actor.role === 'superAdmin') return true
      if (actor.role !== 'orgAdmin') return false
      return idOf((data as { organization?: unknown } | undefined)?.organization) === actor.organizationId
    },
    update: ({ req }) => {
      const actor = actorFromReq(req)
      if (!actor) return false
      if (actor.role === 'superAdmin') return true
      if (actor.role === 'orgAdmin' && actor.organizationId) {
        return { organization: { equals: actor.organizationId } } as Where
      }
      return false
    },
    delete: ({ req }) => isSuperAdminReq(req),
  },
}
