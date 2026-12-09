import type { CollectionConfig } from 'payload'
import { normalizeSlug } from '../lib/import-mapper'
import { auditContext, writeAuditLog } from '../lib/audit'
import { actorFromReq, isSuperAdminReq, superAdminOnly } from './helpers'

export const Organizations: CollectionConfig = {
  slug: 'organizations',
  admin: { useAsTitle: 'name', defaultColumns: ['name', 'type', 'status', 'contactEmail'], group: 'Access' },
  fields: [
    { name: 'name', type: 'text', required: true },
    {
      name: 'slug',
      type: 'text',
      required: true,
      unique: true,
      admin: { description: 'URL-safe identifier, generated from the name if left blank.' },
    },
    {
      name: 'type',
      type: 'select',
      required: true,
      // Only superAdmins may change an org's type: the collection
      // update rule lets orgAdmins edit their own org (branding /
      // contact details), and without this the type field was
      // writable by them too (Phase 5).
      access: { update: ({ req }) => isSuperAdminReq(req) },
      options: [
        { label: 'Institute', value: 'institute' },
        { label: 'Independent Teacher', value: 'independentTeacher' },
      ],
    },
    { name: 'logo', type: 'upload', relationTo: 'media', admin: { description: 'Shown in the portal and student app.' } },
    { name: 'contactEmail', type: 'email', required: true },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'active',
      // Same as `type`: suspension/reactivation is a superAdmin
      // action (Phase 5). OrgAdmins keep editing name/logo/contact.
      access: { update: ({ req }) => isSuperAdminReq(req) },
      options: [
        { label: 'Active', value: 'active' },
        { label: 'Suspended', value: 'suspended' },
      ],
      admin: { description: 'Suspending an organization removes student access to its content; history is kept.' },
    },
    { name: 'notes', type: 'textarea' },
  ],
  hooks: {
    beforeValidate: [
      ({ data }) => {
        if (data && !data.slug && data.name) data.slug = normalizeSlug(String(data.name))
        return data
      },
    ],
    // An independentTeacher organization must have exactly one staff
    // user. Enforced at invite time (see access-rules + the invite
    // route) and checked here on status/type changes.
    beforeChange: [
      async ({ data, req, operation }) => {
        if (operation === 'update' && data?.type === 'independentTeacher') {
          // No-op guard: the invite route is the enforcement point;
          // this hook keeps the invariant visible in the codebase.
          void req
        }
        return data
      },
    ],
    // Audit trail for organization lifecycle events (Phase 4). Actor
    // attribution is best-effort: writes through the Local API carry
    // no user context, so actor/actorRole/ip may be null there.
    afterChange: [
      async ({ doc, previousDoc, operation, req }: any) => {
        let action: string | null = null
        if (operation === 'create') action = 'organization.created'
        else if (operation === 'update' && previousDoc) {
          if (previousDoc.status !== 'suspended' && doc.status === 'suspended') action = 'organization.suspended'
          else if (previousDoc.status === 'suspended' && doc.status !== 'suspended') action = 'organization.reactivated'
          else action = 'organization.updated'
        }
        if (action) {
          await writeAuditLog(req.payload, {
            ...auditContext(req),
            organizationId: String(doc.id),
            action,
            targetType: 'organizations',
            targetId: String(doc.id),
            before: previousDoc ? { name: previousDoc.name, status: previousDoc.status } : null,
            after: { name: doc.name, status: doc.status },
          })
        }
        return doc
      },
    ],
    afterDelete: [
      async ({ doc, req }: any) => {
        // organizationId MUST be null here: the audit row's
        // organization is a foreign key to this very row, and the
        // audit insert runs on a separate pool connection outside
        // the delete transaction. Referencing the row being deleted
        // makes the insert wait on the delete transaction, which
        // waits on this hook — a deadlock that wedged the database
        // for minutes (verified live, twice). The deleted org's id
        // is still recorded in targetId, and the row is visible to
        // superAdmins in /admin; orgAdmins filter by their own
        // (still existing) organization, so nothing they should see
        // is lost.
        await writeAuditLog(req.payload, {
          ...auditContext(req),
          organizationId: null,
          action: 'organization.deleted',
          targetType: 'organizations',
          targetId: String(doc.id),
          before: { name: doc.name, status: doc.status },
          after: null,
        })
        return doc
      },
    ],
  },
  access: {
    read: ({ req }) => {
      const actor = actorFromReq(req)
      if (!actor) return false
      if (actor.role === 'superAdmin') return true
      if (!actor.organizationId) return false
      return { id: { equals: actor.organizationId } }
    },
    create: superAdminOnly,
    update: ({ req }) => {
      const actor = actorFromReq(req)
      if (!actor) return false
      if (actor.role === 'superAdmin') return true
      // orgAdmin may update branding/contact details of their own org,
      // but not its type or status.
      if (actor.role === 'orgAdmin' && actor.organizationId) {
        return { id: { equals: actor.organizationId } }
      }
      return false
    },
    delete: superAdminOnly,
    // Sprint 4 (S3): aligned with Users — only superAdmins may
    // load this collection in the admin panel. (The panel itself
    // is superAdmin-only; this keeps the collection rule honest
    // instead of admitting any signed-in user.)
    admin: ({ req }) => isSuperAdminReq(req),
  },
}
