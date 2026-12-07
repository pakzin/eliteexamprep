import type { CollectionConfig, PayloadRequest } from 'payload'
import { idOf } from '../lib/access-rules'
import { actorFromReq, isSuperAdminReq } from './helpers'

/**
 * Helpers for the student-owned / progress collections. Teachers and
 * orgAdmins read attempts & performance only for students in scope;
 * students read only their own rows. Writes go through the Learning
 * Record Service with overrideAccess — direct REST writes are
 * superAdmin-only so history cannot be rewritten from the browser.
 */
export async function userIdsInScope(req: PayloadRequest): Promise<string[] | null> {
  const actor = actorFromReq(req)
  if (!actor || !actor.organizationId) return null
  if (actor.role === 'orgAdmin') {
    const users = await req.payload.find({
      collection: 'users',
      where: { organization: { equals: actor.organizationId } },
      limit: 1000,
      depth: 0,
      overrideAccess: true,
    })
    return users.docs.map((u: { id: unknown }) => String(u.id))
  }
  if (actor.role === 'teacher') {
    const classes = await req.payload.find({
      collection: 'classes',
      where: { teachers: { contains: actor.id } },
      limit: 100,
      depth: 0,
      overrideAccess: true,
    })
    const ids = new Set<string>()
    for (const c of classes.docs as { students?: unknown[] }[]) {
      for (const s of c.students ?? []) {
        const id = idOf(s)
        if (id) ids.add(id)
      }
    }
    return [...ids]
  }
  return null
}

export const Bookmarks: CollectionConfig = {
  slug: 'bookmarks',
  admin: { useAsTitle: 'question', group: 'Learning' },
  fields: [
    { name: 'user', type: 'relationship', relationTo: 'users', required: true },
    { name: 'question', type: 'relationship', relationTo: 'questions', required: true },
  ],
  access: {
    read: ({ req }) => {
      const actor = actorFromReq(req)
      if (!actor) return false
      if (actor.role === 'superAdmin') return true
      return { user: { equals: actor.id } }
    },
    create: ({ req, data }) => {
      const actor = actorFromReq(req)
      if (!actor) return false
      if (actor.role === 'superAdmin') return true
      return actor.role === 'student' && idOf((data as { user?: unknown })?.user) === actor.id
    },
    update: ({ req }) => {
      const actor = actorFromReq(req)
      if (!actor) return false
      if (actor.role === 'superAdmin') return true
      return { user: { equals: actor.id } }
    },
    delete: ({ req }) => {
      const actor = actorFromReq(req)
      if (!actor) return false
      if (actor.role === 'superAdmin') return true
      return { user: { equals: actor.id } }
    },
  },
}

export const Attempts: CollectionConfig = {
  slug: 'attempts',
  admin: { useAsTitle: 'clientAttemptId', group: 'Learning', defaultColumns: ['user', 'question', 'isCorrect', 'source', 'attemptedAt'] },
  fields: [
    { name: 'clientAttemptId', type: 'text', required: true, unique: true, admin: { description: 'Client-generated UUID; replays with the same id are deduplicated.' } },
    { name: 'user', type: 'relationship', relationTo: 'users', required: true },
    { name: 'question', type: 'relationship', relationTo: 'questions', required: true },
    { name: 'response', type: 'text', required: true },
    { name: 'isCorrect', type: 'checkbox', required: true, defaultValue: false },
    {
      name: 'source',
      type: 'select',
      required: true,
      defaultValue: 'practice',
      options: ['practice', 'library', 'revision'],
    },
    { name: 'attemptedAt', type: 'date', required: true },
  ],
  access: {
    read: async ({ req }) => {
      const actor = actorFromReq(req)
      if (!actor) return false
      if (actor.role === 'superAdmin') return true
      if (actor.role === 'student') return { user: { equals: actor.id } }
      const ids = await userIdsInScope(req)
      if (!ids) return false
      return { user: { in: ids } }
    },
    create: ({ req }) => isSuperAdminReq(req),
    update: ({ req }) => isSuperAdminReq(req),
    delete: ({ req }) => isSuperAdminReq(req),
  },
}

export const TopicPerformance: CollectionConfig = {
  slug: 'topicPerformance',
  admin: { useAsTitle: 'topic', group: 'Learning', defaultColumns: ['user', 'topic', 'mastery', 'attemptCount', 'label'] },
  fields: [
    { name: 'user', type: 'relationship', relationTo: 'users', required: true },
    { name: 'topic', type: 'relationship', relationTo: 'topics', required: true },
    { name: 'mastery', type: 'number', required: true, min: 0, max: 1, defaultValue: 0 },
    { name: 'attemptCount', type: 'number', required: true, min: 0, defaultValue: 0 },
    {
      name: 'label',
      type: 'select',
      required: true,
      defaultValue: 'Insufficient data',
      options: ['Insufficient data', 'Weak', 'Developing', 'Secure'],
    },
  ],
  access: {
    read: async ({ req }) => {
      const actor = actorFromReq(req)
      if (!actor) return false
      if (actor.role === 'superAdmin') return true
      if (actor.role === 'student') return { user: { equals: actor.id } }
      const ids = await userIdsInScope(req)
      if (!ids) return false
      return { user: { in: ids } }
    },
    create: ({ req }) => isSuperAdminReq(req),
    update: ({ req }) => isSuperAdminReq(req),
    delete: ({ req }) => isSuperAdminReq(req),
  },
}
