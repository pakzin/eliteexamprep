import type { CollectionConfig } from 'payload'
import { auditIp, writeAuditLog } from '../lib/audit'
import { idOf } from '../lib/access-rules'
import { orgScopedAccess, superAdminOnly } from './helpers'

export const ExamAccess: CollectionConfig = {
  slug: 'examAccess',
  admin: {
    useAsTitle: 'subject',
    defaultColumns: ['organization', 'qualification', 'board', 'subject', 'seatLimit', 'startDate', 'endDate', 'isActive'],
    group: 'Access',
  },
  fields: [
    { name: 'organization', type: 'relationship', relationTo: 'organizations', required: true },
    { name: 'qualification', type: 'relationship', relationTo: 'qualifications', required: true },
    { name: 'board', type: 'relationship', relationTo: 'boards', required: true },
    { name: 'subject', type: 'relationship', relationTo: 'subjects', required: true },
    {
      name: 'seatLimit',
      type: 'number',
      required: true,
      min: 1,
      admin: { description: 'Maximum active students for this grant. New invites/activations are blocked at the limit.' },
    },
    { name: 'startDate', type: 'date', required: true },
    {
      name: 'endDate',
      type: 'date',
      required: true,
      validate: (value, { siblingData }) => {
        const startDate = (siblingData as { startDate?: string } | undefined)?.startDate
        if (!value || !startDate) return true
        return new Date(value) >= new Date(String(startDate))
          ? true
          : 'End date must be on or after the start date.'
      },
    },
    { name: 'isActive', type: 'checkbox', defaultValue: true, admin: { description: 'Revoking access: uncheck instead of deleting, so history is kept.' } },
  ],
  hooks: {
    afterChange: [
      async ({ doc, previousDoc, operation, req }: any) => {
        await writeAuditLog(req.payload, {
          actorId: req.user?.id ? String(req.user.id) : null,
          actorRole: req.user?.role ?? null,
          organizationId: idOf(doc?.organization),
          action: operation === 'create' ? 'grant.created' : 'grant.updated',
          targetType: 'examAccess',
          targetId: String(doc.id),
          before: previousDoc ?? null,
          after: doc,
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
          action: 'grant.deleted',
          targetType: 'examAccess',
          targetId: String(doc.id),
          before: doc,
          after: null,
          ip: auditIp(req),
        })
        return doc
      },
    ],
  },
  access: {
    read: orgScopedAccess,
    create: superAdminOnly,
    update: superAdminOnly,
    delete: superAdminOnly,
  },
}
