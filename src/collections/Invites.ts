import type { CollectionConfig } from 'payload'
import { auditContext, writeAuditLog } from '../lib/audit'
import { idOf } from '../lib/access-rules'
import { staffOrgScopedAccess, superAdminOnly } from './helpers'

/**
 * Invites are created by the server route (src/app/(frontend)/api/app/invites) which
 * generates a random token, stores only its SHA-256 hash here, and
 * emails the plain token in a Brevo link that expires in 7 days.
 * The `token` field below therefore holds the hash, never the secret.
 */
export const Invites: CollectionConfig = {
  slug: 'invites',
  admin: { useAsTitle: 'email', defaultColumns: ['email', 'role', 'organization', 'expiresAt', 'acceptedAt'], group: 'Access' },
  fields: [
    { name: 'organization', type: 'relationship', relationTo: 'organizations', required: true },
    { name: 'email', type: 'email', required: true },
    {
      name: 'role',
      type: 'select',
      required: true,
      options: [
        { label: 'Organization admin', value: 'orgAdmin' },
        { label: 'Teacher', value: 'teacher' },
        { label: 'Student', value: 'student' },
      ],
    },
    { name: 'class', type: 'relationship', relationTo: 'classes' },
    {
      name: 'token',
      type: 'text',
      required: true,
      admin: { readOnly: true, description: 'SHA-256 hash of the invite token. The plain token is only ever sent by email.' },
      access: {
        read: ({ req }) => req.user?.role === 'superAdmin',
      },
    },
    { name: 'expiresAt', type: 'date', required: true },
    { name: 'acceptedAt', type: 'date' },
  ],
  hooks: {
    afterChange: [
      async ({ doc, previousDoc, operation, req }: any) => {
        if (operation === 'create') {
          await writeAuditLog(req.payload, {
            ...auditContext(req),
            organizationId: idOf(doc?.organization),
            action: 'invite.sent',
            targetType: 'invites',
            targetId: String(doc.id),
            before: null,
            after: { email: doc.email, role: doc.role },
          })
        } else if (operation === 'update' && previousDoc) {
          // Token rotation = resend; acceptedAt set = acceptance.
          const action =
            !previousDoc.acceptedAt && doc.acceptedAt
              ? 'invite.accepted'
              : previousDoc.token !== doc.token
                ? 'invite.resent'
                : null
          if (action) {
            await writeAuditLog(req.payload, {
              ...auditContext(req),
              organizationId: idOf(doc?.organization),
              action,
              targetType: 'invites',
              targetId: String(doc.id),
              before: { email: doc.email, role: doc.role },
              after: { email: doc.email, role: doc.role, acceptedAt: doc.acceptedAt ?? null },
            })
          }
        }
        return doc
      },
    ],
    afterDelete: [
      async ({ doc, req }: any) => {
        await writeAuditLog(req.payload, {
          ...auditContext(req),
          organizationId: idOf(doc?.organization),
          action: 'invite.revoked',
          targetType: 'invites',
          targetId: String(doc.id),
          before: { email: doc.email, role: doc.role },
          after: null,
        })
        return doc
      },
    ],
  },
  access: {
    // Staff-only org scope (Sprint 4, G1): students must not
    // enumerate pending invites org-wide. Invite acceptance never
    // reads via REST — the accept route hash-compares the token
    // with overrideAccess — so denying students here breaks
    // nothing.
    read: staffOrgScopedAccess,
    // Invites are created/resent only through the server route, which
    // enforces seat limits and the independent-teacher rule and uses
    // overrideAccess; direct REST creation is superAdmin-only.
    create: superAdminOnly,
    update: superAdminOnly,
    delete: superAdminOnly,
  },
}
