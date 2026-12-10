import type { CollectionConfig, Where } from 'payload'
import { idOf } from '../lib/access-rules'
import { questionPartsSchema } from '../lib/validation'
import { actorFromReq, isSuperAdminReq } from './helpers'

/**
 * Questions. `correctAnswer` and `workedSolution` are hidden from
 * students by field-level access and are only ever revealed by the
 * marking server route, after a submission (see
 * src/app/(frontend)/api/app/practice/route.ts). The denormalised `subject`, `board`
 * and `year` fields are populated from the topic/paper in a hook so
 * the student read rule and the library filters can query them in one
 * hop; they are read-only in the admin panel.
 *
 * Soft delete: set `isActive` to false. Only superAdmins can hard-delete.
 */
export const Questions: CollectionConfig = {
  slug: 'questions',
  admin: {
    useAsTitle: 'slug',
    defaultColumns: ['slug', 'topic', 'answerType', 'difficulty', 'marks', 'isImportant', 'isActive'],
    group: 'Content',
  },
  fields: [
    { name: 'slug', type: 'text', required: true, unique: true },
    { name: 'topic', type: 'relationship', relationTo: 'topics', required: true },
    {
      name: 'subject',
      type: 'relationship',
      relationTo: 'subjects',
      admin: { readOnly: true, description: 'Populated automatically from the topic.' },
    },
    {
      name: 'board',
      type: 'relationship',
      relationTo: 'boards',
      admin: { readOnly: true, description: 'Populated automatically from the paper, when linked.' },
    },
    {
      name: 'year',
      type: 'number',
      admin: { readOnly: true, description: 'Populated automatically from the paper, when linked.' },
    },
    {
      name: 'text',
      type: 'textarea',
      required: true,
      admin: {
        description: 'Question text in LaTeX. Use $...$ for inline maths and $$...$$ for display maths. The preview below renders it live with KaTeX.',
        components: { Field: '@/components/admin/KatexField' },
      },
    },
    {
      name: 'answerType',
      type: 'select',
      required: true,
      options: [
        { label: 'Numeric', value: 'numeric' },
        { label: 'Multiple choice', value: 'mcq' },
        { label: 'Algebraic', value: 'algebraic' },
      ],
    },
    {
      name: 'correctAnswer',
      type: 'text',
      required: true,
      admin: { description: 'Numeric value, MCQ option id, or algebraic expression. Never shown to students before submission.' },
      access: { read: ({ req }) => req.user?.role === 'superAdmin' || req.user?.role === 'orgAdmin' || req.user?.role === 'teacher' },
    },
    {
      name: 'tolerance',
      type: 'number',
      defaultValue: 0.01,
      admin: { description: 'Numeric marking: |value − expected| ≤ tolerance × max(1, |expected|).' },
    },
    {
      name: 'options',
      type: 'array',
      admin: { description: 'MCQ options. The optionId is what correctAnswer must match.' },
      fields: [
        { name: 'optionId', type: 'text', required: true },
        { name: 'label', type: 'text', required: true },
      ],
    },
    {
      name: 'hints',
      type: 'array',
      admin: { description: 'Ordered hints, unlocked one at a time in practice. Hints may contain LaTeX.' },
      fields: [{ name: 'hint', type: 'textarea', required: true }],
    },
    {
      name: 'workedSolution',
      type: 'textarea',
      admin: { description: 'Shown only after a submission. May contain LaTeX.' },
      access: { read: ({ req }) => req.user?.role === 'superAdmin' || req.user?.role === 'orgAdmin' || req.user?.role === 'teacher' },
    },
    { name: 'marks', type: 'number', required: true, defaultValue: 1, min: 1 },
    {
      name: 'difficulty',
      type: 'select',
      required: true,
      defaultValue: 'medium',
      options: [
        { label: 'Easy', value: 'easy' },
        { label: 'Medium', value: 'medium' },
        { label: 'Hard', value: 'hard' },
      ],
    },
    { name: 'images', type: 'relationship', relationTo: 'media', hasMany: true },
    { name: 'paper', type: 'relationship', relationTo: 'papers' },
    {
      name: 'pastPaper',
      type: 'relationship',
      relationTo: 'pastPapers',
      access: { read: ({ req }) => req.user?.role === 'superAdmin' || req.user?.role === 'orgAdmin' || req.user?.role === 'teacher' },
      admin: {
        description:
          'The source past-paper PDF this question was extracted from (pastPapers row), when known. Different from "paper" (the exam sitting). Staff-only: students never see the link, only the importance marker. Set by the OCR save flow when a question is saved from /admin/ocr?pastPaper=<id>.',
      },
    },
    {
      name: 'importanceScore',
      type: 'number',
      min: 0,
      admin: {
        readOnly: true,
        description:
          'AUTOMATIC SIGNAL, not a verdict: distinct years the question stem (or stem family) was seen across past papers, from frequency analysis (src/lib/question-importance.ts). Do not edit by hand — it is set by the analysis, and it is distinct from the human "Most important" flag below.',
      },
    },
    {
      name: 'isImportant',
      type: 'checkbox',
      defaultValue: false,
      admin: {
        description:
          'HUMAN FLAG, set only after super-admin review: this question is confirmed "Most important" and students see that label. Confirming or overriding the automatic signal above is the point of this flag — a question can be flagged here even with a low signal, and a high signal alone shows only as "Frequently asked".',
      },
    },
    {
      name: 'timesSeen',
      type: 'number',
      min: 0,
      defaultValue: 0,
      admin: { readOnly: true, description: 'AUTOMATIC SIGNAL: total appearances of the stem family across past papers (one per paper). Set by frequency analysis; see importanceScore.' },
    },
    {
      name: 'yearsSeen',
      type: 'number',
      min: 0,
      defaultValue: 0,
      admin: { readOnly: true, description: 'AUTOMATIC SIGNAL: distinct years the stem family was seen. Set by frequency analysis; see importanceScore.' },
    },
    {
      name: 'commandWord',
      type: 'select',
      admin: { description: 'The command word in the question stem, used for filtering and search.' },
      options: [
        { label: 'Calculate', value: 'calculate' },
        { label: 'Show that', value: 'show that' },
        { label: 'Find', value: 'find' },
        { label: 'Prove', value: 'prove' },
        { label: 'Sketch', value: 'sketch' },
        { label: 'Explain', value: 'explain' },
        { label: 'Hence', value: 'hence' },
      ],
    },
    {
      name: 'skills',
      type: 'array',
      admin: { description: 'Skills this question practises (e.g. factorising, power rule).' },
      fields: [{ name: 'skill', type: 'text', required: true }],
    },
    {
      name: 'estimatedMinutes',
      type: 'number',
      min: 1,
      admin: { description: 'Rough time a student should spend on this question.' },
    },
    {
      name: 'parts',
      type: 'json',
      // Per-part correctAnswer/workedSolution live inside this JSON
      // field, so it needs the same student-hiding rule as the
      // top-level keys: without it, a student reading via Payload
      // REST received part answers (Phase 5, live-proven). Server
      // code reads with overrideAccess and strips part keys itself
      // in publicSessionQuestion, so sessions are unaffected.
      access: { read: ({ req }) => req.user?.role === 'superAdmin' || req.user?.role === 'orgAdmin' || req.user?.role === 'teacher' },
      admin: {
        description:
          'Multi-part questions: a JSON array of parts (a), (b), (c), each with its own answerType, correctAnswer, marks, hints and workedSolution, under the shared stem above. Leave empty for a single-part question. Example: [{"label":"a","text":"Find x.","answerType":"numeric","correctAnswer":"3","marks":2}]. Parts are validated on save.',
      },
    },
    {
      name: 'isActive',
      type: 'checkbox',
      defaultValue: true,
      admin: { description: 'Soft delete: uncheck to withdraw a question without deleting history.' },
    },
  ],
  hooks: {
    beforeChange: [
      async ({ data, req }) => {
        if (!data) return data
        // Multi-part questions: validate the parts JSON before saving.
        // An empty/missing value means a single-part question and is fine.
        if (data.parts !== undefined && data.parts !== null && !(Array.isArray(data.parts) && data.parts.length === 0)) {
          const parsed = questionPartsSchema.safeParse(data.parts)
          if (!parsed.success) {
            throw new Error(`Invalid question parts: ${parsed.error.issues.map((i) => i.message).join('; ')}`)
          }
          data.parts = parsed.data
        }
        // Denormalise subject from topic.
        if (data.topic) {
          try {
            const topic = await req.payload.findByID({
              collection: 'topics',
              id: idOf(data.topic) ?? data.topic,
              depth: 0,
              overrideAccess: true,
            })
            const subjectId = idOf((topic as { subject?: unknown }).subject)
            if (subjectId) data.subject = subjectId
          } catch {
            // Leave subject as-is; the seed script sets it explicitly.
          }
        }
        if (data.paper) {
          try {
            const paper = await req.payload.findByID({
              collection: 'papers',
              id: idOf(data.paper) ?? data.paper,
              depth: 0,
              overrideAccess: true,
            })
            const boardId = idOf((paper as { board?: unknown }).board)
            if (boardId) data.board = boardId
            if (typeof (paper as { year?: unknown }).year === 'number') data.year = paper.year
          } catch {
            // Leave board/year as-is.
          }
        }
        return data
      },
    ],
  },
  access: {
    read: async ({ req }) => {
      const actor = actorFromReq(req)
      if (!actor) return false
      if (actor.role === 'superAdmin' || actor.role === 'orgAdmin' || actor.role === 'teacher') return true
      if (actor.role !== 'student' || !actor.organizationId) return false
      // Student: only active questions covered by a live grant of
      // their own organization. Resolve granted subjects -> topics.
      const org = await req.payload.findByID({
        collection: 'organizations',
        id: actor.organizationId,
        depth: 0,
        overrideAccess: true,
      }).catch(() => null)
      if (!org || org.status !== 'active') return false
      const now = new Date()
      const grants = await req.payload.find({
        collection: 'examAccess',
        where: {
          and: [
            { organization: { equals: actor.organizationId } },
            { isActive: { equals: true } },
            { startDate: { less_than_equal: now.toISOString() } },
            { endDate: { greater_than_equal: now.toISOString() } },
          ],
        },
        limit: 100,
        depth: 0,
        overrideAccess: true,
      })
      const subjectIds = new Set(grants.docs.map((g) => idOf((g as { subject?: unknown }).subject)).filter(Boolean) as string[])
      if (subjectIds.size === 0) return false
      const topics = await req.payload.find({
        collection: 'topics',
        where: { subject: { in: [...subjectIds] } },
        limit: 500,
        depth: 0,
        overrideAccess: true,
      })
      const topicIds = topics.docs.map((t) => String(t.id))
      if (topicIds.length === 0) return false
      return { and: [{ isActive: { equals: true } }, { topic: { in: topicIds } }] } as Where
    },
    create: ({ req }) => isSuperAdminReq(req),
    update: ({ req }) => isSuperAdminReq(req),
    delete: ({ req }) => isSuperAdminReq(req),
  },
}
