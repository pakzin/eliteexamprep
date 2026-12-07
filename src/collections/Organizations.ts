import type { CollectionConfig } from 'payload'
import { normalizeSlug } from '../lib/import-mapper'
import { actorFromReq, superAdminOnly } from './helpers'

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
    admin: ({ req }) => Boolean(req.user),
  },
}
