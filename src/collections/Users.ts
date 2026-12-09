import type { CollectionConfig, Where } from 'payload'
import { auditContext, writeAuditLog } from '../lib/audit'
import { idOf } from '../lib/access-rules'
import { loginLockMs } from '../lib/login-lock'
import { actorFromReq, isSuperAdminReq } from './helpers'

export const Users: CollectionConfig = {
  slug: 'users',
  admin: {
    useAsTitle: 'name',
    defaultColumns: ['name', 'email', 'role', 'organization', 'status'],
    group: 'Access',
  },
  auth: {
    // Email verification + password reset go through the Brevo SMTP
    // transport configured in payload.config.ts.
    verify: {
      generateEmailSubject: () => 'Verify your Elite Exam Prep account',
      generateEmailHTML: ({ token }: { token?: string } = {}) =>
        `<p>Verify your account:</p><p><a href="${process.env.APP_URL ?? ''}/verify?token=${token}">Verify email</a></p>`,
    },
    forgotPassword: {
      generateEmailSubject: () => 'Reset your Elite Exam Prep password',
      generateEmailHTML: ({ token }: { token?: string } = {}) =>
        `<p>Reset your password:</p><p><a href="${process.env.APP_URL ?? ''}/reset-password?token=${token}">Reset password</a></p>`,
    },
    maxLoginAttempts: 5,
    // 15 minutes by default, matching the documented "login 5/15 min"
    // preset (RATE_LIMITS.login) — Phase 5 aligned the lock to the
    // docs; it was 10 minutes before, contradicting README + preset.
    // loginLockMs() honours LOGIN_LOCK_MS only so e2e can prove the
    // lock releases without waiting 15 real minutes; unset in
    // production (see src/lib/login-lock.ts).
    lockTime: loginLockMs(),
  },
  fields: [
    { name: 'name', type: 'text', required: true },
    {
      name: 'role',
      type: 'select',
      required: true,
      defaultValue: 'student',
      options: [
        { label: 'Super Admin', value: 'superAdmin' },
        { label: 'Organization Admin', value: 'orgAdmin' },
        { label: 'Teacher', value: 'teacher' },
        { label: 'Student', value: 'student' },
      ],
      access: {
        // Only superAdmins (and orgAdmins creating staff in their own
        // org via the portal, through the server route) may set roles.
        update: ({ req }) => isSuperAdminReq(req) || req.user?.role === 'orgAdmin',
      },
    },
    {
      name: 'organization',
      type: 'relationship',
      relationTo: 'organizations',
      // Empty for superAdmin.
      access: {
        update: ({ req }) => isSuperAdminReq(req),
      },
    },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'invited',
      options: [
        { label: 'Invited', value: 'invited' },
        { label: 'Active', value: 'active' },
        { label: 'Suspended', value: 'suspended' },
      ],
      access: {
        // Sprint 4 (G4): only superAdmins and orgAdmins may change
        // status through REST. The suspend/reactivate route uses
        // overrideAccess, and the collection update rule already
        // confines orgAdmins to their own org — without this gate a
        // suspended student could PATCH their own row back to
        // active, since self-updates are allowed for profiles.
        update: ({ req }) => isSuperAdminReq(req) || req.user?.role === 'orgAdmin',
      },
    },
    { name: 'examDate', type: 'date', admin: { description: 'Student exam date, shown as a countdown on the dashboard.' } },
    {
      name: 'teacherNotes',
      type: 'textarea',
      admin: { description: 'Private notes for teachers/org admins about this student. Never shown to the student.' },
      access: {
        // Students must never read or write this field; teachers/orgAdmins
        // are already scoped to their own org/classes by collection access.
        read: ({ req }) =>
          isSuperAdminReq(req) || req.user?.role === 'orgAdmin' || req.user?.role === 'teacher',
        update: ({ req }) =>
          isSuperAdminReq(req) || req.user?.role === 'orgAdmin' || req.user?.role === 'teacher',
      },
    },
    {
      name: 'uiPreferences',
      type: 'json',
      admin: {
        description:
          'Per-user UI state: welcome-tour seen and onboarding-checklist dismissal. Written only by the app for the signed-in user; never shown to other users.',
      },
      access: {
        // Only the owning user (or a superAdmin) may read or write this
        // field. Server routes use overrideAccess and enforce ownership
        // themselves; this rule protects REST/Local API reads.
        read: ({ req, doc }) =>
          isSuperAdminReq(req) || (req.user ? String(req.user.id) === String((doc as any)?.id) : false),
        update: ({ req, doc }) =>
          isSuperAdminReq(req) || (req.user ? String(req.user.id) === String((doc as any)?.id) : false),
      },
    },
  ],
  hooks: {
    beforeChange: [
      async ({ data, operation, originalDoc, req }: any) => {
        // Sprint 4 (G4): role escalation guard. The `role` field
        // rule lets orgAdmins set roles, and has no create gate, so
        // without this hook an orgAdmin could create or promote a
        // user to superAdmin through REST. Only a superAdmin actor
        // may assign the superAdmin role or remove it from an
        // existing superAdmin. System writes (seed, bootstrap,
        // invite acceptance) have no req.user and are unaffected.
        if (req.user && !isSuperAdminReq(req) && data?.role !== undefined) {
          if (operation === 'create' && data.role === 'superAdmin') {
            throw new Error('Only a super admin may assign the superAdmin role.')
          }
          if (
            operation === 'update' &&
            data.role !== originalDoc?.role &&
            (data.role === 'superAdmin' || originalDoc?.role === 'superAdmin')
          ) {
            throw new Error('Only a super admin may assign or remove the superAdmin role.')
          }
        }
        return data
      },
    ],
    afterChange: [
      async ({ doc, previousDoc, operation, req }: any) => {
        if (operation !== 'update' || !previousDoc) return doc
        const actions: string[] = []
        if (previousDoc.role !== doc.role) actions.push('user.roleChanged')
        if (previousDoc.status !== 'suspended' && doc.status === 'suspended') actions.push('user.deactivated')
        if (previousDoc.status === 'suspended' && doc.status !== 'suspended') actions.push('user.reactivated')
        for (const action of actions) {
          await writeAuditLog(req.payload, {
            ...auditContext(req),
            organizationId: idOf(doc?.organization),
            action,
            targetType: 'users',
            targetId: String(doc.id),
            before: { role: previousDoc.role, status: previousDoc.status },
            after: { role: doc.role, status: doc.status },
          })
        }
        return doc
      },
    ],
    afterDelete: [
      async ({ doc, req }: any) => {
        await writeAuditLog(req.payload, {
          ...auditContext(req),
          organizationId: idOf(doc?.organization),
          action: 'user.deleted',
          targetType: 'users',
          targetId: String(doc.id),
          before: { email: doc.email, role: doc.role, status: doc.status },
          after: null,
        })
        return doc
      },
    ],
  },
  access: {
    read: async ({ req }) => {
      const actor = actorFromReq(req)
      if (!actor) return false
      if (actor.role === 'superAdmin') return true
      if (actor.role === 'student') return { id: { equals: actor.id } } as Where
      if (!actor.organizationId) return { id: { equals: actor.id } } as Where
      if (actor.role === 'orgAdmin') {
        return { organization: { equals: actor.organizationId } } as Where
      }
      // Teacher: only students in their own classes (plus themselves).
      const classes = await req.payload.find({
        collection: 'classes',
        where: { teachers: { contains: actor.id } },
        limit: 100,
        depth: 0,
        overrideAccess: true,
      })
      const studentIds = new Set<string>()
      for (const c of classes.docs as unknown as { students?: unknown[] }[]) {
        for (const s of c.students ?? []) {
          const id = idOf(s)
          if (id) studentIds.add(id)
        }
      }
      studentIds.add(actor.id)
      return { id: { in: [...studentIds] } } as Where
    },
    create: ({ req, data }) => {
      const actor = actorFromReq(req)
      if (!actor) return false
      if (actor.role === 'superAdmin') return true
      // orgAdmin creating a user in their own organization (portal invites
      // go through the server route, which uses overrideAccess).
      if (actor.role === 'orgAdmin') {
        const orgId = idOf((data as { organization?: unknown } | undefined)?.organization)
        return !!orgId && orgId === actor.organizationId
      }
      return false
    },
    update: ({ req }) => {
      const actor = actorFromReq(req)
      if (!actor) return false
      if (actor.role === 'superAdmin') return true
      if (actor.role === 'orgAdmin' && actor.organizationId) {
        return { organization: { equals: actor.organizationId } } as Where
      }
      // Anyone may update their own profile (name / examDate).
      return { id: { equals: actor.id } } as Where
    },
    delete: ({ req }) => isSuperAdminReq(req),
    // Admin-panel separation: the super admin panel is totally
    // separate from the portal and the student app. Only superAdmins
    // may load it; every other signed-in role is refused here, and
    // no link to /admin exists anywhere in the frontend surfaces.
    admin: ({ req }) => isSuperAdminReq(req),
  },
}
