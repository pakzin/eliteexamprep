import type { CollectionConfig, Where } from 'payload'
import { idOf } from '../lib/access-rules'
import { actorFromReq, isSuperAdminReq } from './helpers'

/**
 * Assignments: a teacher/orgAdmin sets work for a class. `type`
 * decides the target — topic practice (a session over topics),
 * a study quiz, or a study item (lecture/notes). Students see
 * assignments for classes they belong to; completing the work
 * creates or links a practice session (topic practice) or a
 * study attempt/completion (quiz/study item).
 */

export const Assignments: CollectionConfig = {
  slug: 'assignments',
  admin: {
    useAsTitle: 'title',
    group: 'Learning',
    defaultColumns: ['title', 'class', 'type', 'dueAt', 'status'],
  },
  fields: [
    { name: 'organization', type: 'relationship', relationTo: 'organizations', required: true },
    { name: 'class', type: 'relationship', relationTo: 'classes', required: true },
    { name: 'createdBy', type: 'relationship', relationTo: 'users', required: true },
    { name: 'title', type: 'text', required: true },
    {
      name: 'type',
      type: 'select',
      required: true,
      defaultValue: 'topicPractice',
      options: [
        { label: 'Topic practice', value: 'topicPractice' },
        { label: 'Quiz', value: 'quiz' },
        { label: 'Study item', value: 'studyItem' },
      ],
    },
    { name: 'topics', type: 'relationship', relationTo: 'topics', hasMany: true },
    { name: 'quiz', type: 'relationship', relationTo: 'learningContents' },
    { name: 'studyItem', type: 'relationship', relationTo: 'learningContents' },
    { name: 'questionCount', type: 'number', required: true, defaultValue: 10, min: 1, max: 50 },
    { name: 'dueAt', type: 'date', required: true },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'active',
      options: [
        { label: 'Active', value: 'active' },
        { label: 'Closed', value: 'closed' },
      ],
    },
  ],
  access: {
    read: async ({ req }) => {
      const actor = actorFromReq(req)
      if (!actor) return false
      if (actor.role === 'superAdmin') return true
      if (!actor.organizationId) return false
      if (actor.role === 'orgAdmin') {
        return { organization: { equals: actor.organizationId } } as Where
      }
      if (actor.role === 'teacher') {
        const classes = await req.payload.find({
          collection: 'classes',
          where: { teachers: { contains: actor.id } },
          limit: 100,
          depth: 0,
          overrideAccess: true,
        })
        const ids = classes.docs.map((c) => String(c.id))
        return { and: [{ organization: { equals: actor.organizationId } }, { class: { in: ids } }] } as Where
      }
      if (actor.role === 'student') {
        const classes = await req.payload.find({
          collection: 'classes',
          where: { students: { contains: actor.id } },
          limit: 100,
          depth: 0,
          overrideAccess: true,
        })
        const ids = classes.docs.map((c) => String(c.id))
        if (ids.length === 0) return false
        return { class: { in: ids } } as Where
      }
      return false
    },
    create: async ({ req, data }) => {
      const actor = actorFromReq(req)
      if (!actor) return false
      if (actor.role === 'superAdmin') return true
      if (actor.role !== 'orgAdmin' && actor.role !== 'teacher') return false
      if (idOf((data as { organization?: unknown } | undefined)?.organization) !== actor.organizationId) return false
      // Sprint 4 (G3): teachers may create only for classes they
      // teach, and the class must belong to the same org. The app
      // route enforces the same check; the REST surface must too.
      const classId = idOf((data as { class?: unknown } | undefined)?.class)
      if (!classId) return false
      const klass: any = await req.payload
        .findByID({ collection: 'classes', id: classId, depth: 0, overrideAccess: true })
        .catch(() => null)
      if (!klass || idOf(klass.organization) !== actor.organizationId) return false
      if (actor.role === 'teacher') {
        const teachers = (klass.teachers ?? []).map((t: unknown) => String(idOf(t) ?? t))
        if (!teachers.includes(actor.id)) return false
      }
      return true
    },
    update: async ({ req }) => {
      const actor = actorFromReq(req)
      if (!actor) return false
      if (actor.role === 'superAdmin') return true
      if (!actor.organizationId) return false
      if (actor.role === 'orgAdmin') {
        return { organization: { equals: actor.organizationId } } as Where
      }
      // Sprint 4 (G3): teachers update only assignments of classes
      // they teach (previously any class in their org).
      if (actor.role === 'teacher') {
        const classes = await req.payload.find({
          collection: 'classes',
          where: { teachers: { contains: actor.id } },
          limit: 100,
          depth: 0,
          overrideAccess: true,
        })
        const ids = classes.docs.map((c) => String(c.id))
        return { and: [{ organization: { equals: actor.organizationId } }, { class: { in: ids } }] } as Where
      }
      return false
    },
    delete: ({ req }) => {
      const actor = actorFromReq(req)
      if (!actor) return false
      if (actor.role === 'superAdmin') return true
      if (actor.role === 'orgAdmin' && actor.organizationId) {
        return { organization: { equals: actor.organizationId } } as Where
      }
      return false
    },
  },
}

export const AiRequests: CollectionConfig = {
  slug: 'aiRequests',
  admin: {
    useAsTitle: 'id',
    group: 'Operations',
    defaultColumns: ['student', 'question', 'type', 'tokens', 'createdAt'],
  },
  fields: [
    { name: 'student', type: 'relationship', relationTo: 'users', required: true },
    { name: 'question', type: 'relationship', relationTo: 'questions', required: true },
    {
      name: 'type',
      type: 'select',
      required: true,
      options: [
        { label: 'Hint', value: 'hint' },
        { label: 'Explain mistake', value: 'explainMistake' },
      ],
    },
    { name: 'tokens', type: 'number', required: true, defaultValue: 0, min: 0 },
    { name: 'latencyMs', type: 'number', required: true, defaultValue: 0, min: 0 },
  ],
  access: {
    read: ({ req }) => {
      const actor = actorFromReq(req)
      if (!actor) return false
      if (actor.role === 'superAdmin') return true
      if (actor.role === 'student') return { student: { equals: actor.id } } as Where
      return false
    },
    create: () => false,
    update: () => false,
    delete: ({ req }) => isSuperAdminReq(req),
  },
}
