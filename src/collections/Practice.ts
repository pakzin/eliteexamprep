import type { CollectionConfig, Where } from 'payload'
import { actorFromReq, isSuperAdminReq } from './helpers'
import { userIdsInScope } from './Learning'

/**
 * Practice sessions and spaced-review items.
 *
 * A session is an ordered list of question ids (JSON, so order is
 * preserved) with per-question answers stored as JSON. Sessions are
 * created by the server route, which builds the list with
 * src/lib/session-builder.ts from grant-scoped questions; answers
 * are marked through the same route with the existing marking
 * engine and recorded through the Learning Record Service. A
 * session survives refresh because all state lives here, not in
 * browser state.
 *
 * Review items are the spaced-repetition schedule: one row per
 * student per question, due at `dueAt`, advancing 1 → 3 → 7 → 21
 * days on correct reviews (see src/lib/review-schedule.ts).
 */


/**
 * Server-written fields (Sprint 4, G2): only superAdmins may set
 * them through REST. The session routes write every one of these
 * with overrideAccess, so gating them closes score/answer forgery
 * (a student PATCHing their own row to set score/maxScore/answers)
 * without touching any server flow. Read access stays open:
 * students read their own scores and answers in summaries.
 */
const serverWrittenField = ({ req }: any) => isSuperAdminReq(req)

export const PracticeSessions: CollectionConfig = {
  slug: 'practiceSessions',
  admin: {
    useAsTitle: 'id',
    group: 'Learning',
    defaultColumns: ['student', 'subject', 'mode', 'status', 'score', 'startedAt'],
  },
  fields: [
    { name: 'student', type: 'relationship', relationTo: 'users', required: true,
    access: { update: serverWrittenField },
  },
    { name: 'organization', type: 'relationship', relationTo: 'organizations', required: true },
    { name: 'subject', type: 'relationship', relationTo: 'subjects', required: true },
    { name: 'topics', type: 'relationship', relationTo: 'topics', hasMany: true, required: true },
    {
      name: 'mode',
      type: 'select',
      required: true,
      defaultValue: 'practice',
      options: [
        { label: 'Practice', value: 'practice' },
        { label: 'Timed', value: 'timed' },
        { label: 'Review', value: 'review' },
      ],
    },
    {
      name: 'questionIds',
      type: 'json',
      required: true,
      admin: { description: 'Ordered question ids for this session, chosen by the session builder.' },
    access: { update: serverWrittenField },
  },
    { name: 'currentIndex', type: 'number', required: true, defaultValue: 0, min: 0,
    access: { create: serverWrittenField, update: serverWrittenField },
  },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'active',
      options: [
        { label: 'Active', value: 'active' },
        { label: 'Completed', value: 'completed' },
        { label: 'Abandoned', value: 'abandoned' },
      ],
    access: { update: serverWrittenField },
  },
    { name: 'startedAt', type: 'date', required: true,
    access: { update: serverWrittenField },
  },
    { name: 'completedAt', type: 'date',
    access: { create: serverWrittenField, update: serverWrittenField },
  },
    {
      name: 'timeLimitSeconds',
      type: 'number',
      admin: { description: 'Timed mode only: total marks × 1.2 minutes.' },
    access: { create: serverWrittenField, update: serverWrittenField },
  },
    { name: 'score', type: 'number', required: true, defaultValue: 0, min: 0,
    access: { create: serverWrittenField, update: serverWrittenField },
  },
    { name: 'maxScore', type: 'number', required: true, defaultValue: 0, min: 0,
    access: { create: serverWrittenField, update: serverWrittenField },
  },
    { name: 'assignment', type: 'relationship', relationTo: 'assignments' },
    {
      name: 'answers',
      type: 'json',
      admin: { description: 'Per-question answers: [{ questionId, response, isCorrect, marksAwarded, maxMarks }].' },
    access: { create: serverWrittenField, update: serverWrittenField },
  },
    {
      name: 'masteryBefore',
      type: 'json',
      admin: { description: 'Topic mastery snapshot taken when the session started.' },
    access: { create: serverWrittenField, update: serverWrittenField },
  },
    {
      name: 'masteryAfter',
      type: 'json',
      admin: { description: 'Topic mastery snapshot taken when the session completed.' },
    access: { create: serverWrittenField, update: serverWrittenField },
  },
  ],
  access: {
    read: async ({ req }) => {
      const actor = actorFromReq(req)
      if (!actor) return false
      if (actor.role === 'superAdmin') return true
      if (actor.role === 'student') return { student: { equals: actor.id } } as Where
      const ids = await userIdsInScope(req)
      if (!ids) return false
      return { student: { in: ids } } as Where
    },
    create: ({ req, data }) => {
      const actor = actorFromReq(req)
      if (!actor) return false
      if (actor.role === 'superAdmin') return true
      // Students create their own sessions through the server route
      // (which uses overrideAccess); direct REST creation is limited
      // to the owning student.
      if (actor.role !== 'student') return false
      const studentId = (data as { student?: unknown } | undefined)?.student
      const id = typeof studentId === 'object' && studentId !== null ? (studentId as { id?: unknown }).id : studentId
      return String(id ?? '') === actor.id
    },
    update: ({ req }) => {
      const actor = actorFromReq(req)
      if (!actor) return false
      if (actor.role === 'superAdmin') return true
      if (actor.role === 'student') return { student: { equals: actor.id } } as Where
      return false
    },
    delete: ({ req }) => isSuperAdminReq(req),
  },
}

export const ReviewItems: CollectionConfig = {
  slug: 'reviewItems',
  admin: {
    useAsTitle: 'question',
    group: 'Learning',
    defaultColumns: ['student', 'question', 'dueAt', 'intervalStep', 'lastResult'],
  },
  fields: [
    { name: 'student', type: 'relationship', relationTo: 'users', required: true },
    { name: 'question', type: 'relationship', relationTo: 'questions', required: true },
    { name: 'dueAt', type: 'date', required: true },
    { name: 'intervalStep', type: 'number', required: true, defaultValue: 0, min: 0, max: 3 },
    {
      name: 'lastResult',
      type: 'select',
      required: true,
      defaultValue: 'wrong',
      options: [
        { label: 'Correct', value: 'correct' },
        { label: 'Wrong', value: 'wrong' },
      ],
    },
    { name: 'lastReviewedAt', type: 'date' },
  ],
  access: {
    read: async ({ req }) => {
      const actor = actorFromReq(req)
      if (!actor) return false
      if (actor.role === 'superAdmin') return true
      if (actor.role === 'student') return { student: { equals: actor.id } } as Where
      const ids = await userIdsInScope(req)
      if (!ids) return false
      return { student: { in: ids } } as Where
    },
    create: ({ req }) => isSuperAdminReq(req),
    update: ({ req }) => isSuperAdminReq(req),
    delete: ({ req }) => isSuperAdminReq(req),
  },
}
