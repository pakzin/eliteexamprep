import type { CollectionConfig, PayloadRequest, Where } from 'payload'
import { auditContext, writeAuditLog } from '../lib/audit'
import { idOf } from '../lib/access-rules'
import {
  resolvePlacement,
  slugifyLearningContent,
  validateLearningContent,
  type LearningContentDocument,
} from '../lib/learning-content'
import { actorFromReq, superAdminOnly } from './helpers'
import { userIdsInScope } from './Learning'

/**
 * Study content, authored and published by the super admin only.
 *
 * - `lectures` are outlines (subject + title + sequence) that notes,
 *   quizzes and papers link to. They are the curriculum spine for
 *   study content, alongside the existing topics.
 * - `learningContents` stores one versioned JSON document per item
 *   (lecture / notes / quiz / past paper, schema
 *   `elite-exam-prep/learning-content` v1). The document is validated
 *   in a hook; on publish, an immutable snapshot is taken and the
 *   revision increments. Students only ever see published snapshots,
 *   through the server routes — the raw document (which carries quiz
 *   answer keys) is hidden from students by field-level access.
 * - `quizAttempts` / `completions` are student history, written only
 *   by the server routes with overrideAccess.
 *
 * Soft delete: set `isActive` to false. Only superAdmins can hard-delete.
 * The admin panel is the only authoring surface: see the separation
 * note in src/collections/Users.ts (`access.admin`).
 */

async function liveGrantSubjectIds(req: PayloadRequest, organizationId: string): Promise<string[] | null> {
  const org = await req.payload
    .findByID({ collection: 'organizations', id: organizationId, depth: 0, overrideAccess: true })
    .catch(() => null)
  if (!org || (org as { status?: string }).status !== 'active') return null
  const now = new Date()
  const grants = await req.payload.find({
    collection: 'examAccess',
    where: {
      and: [
        { organization: { equals: organizationId } },
        { isActive: { equals: true } },
        { startDate: { less_than_equal: now.toISOString() } },
        { endDate: { greater_than_equal: now.toISOString() } },
      ],
    },
    limit: 100,
    depth: 0,
    overrideAccess: true,
  })
  const ids = grants.docs
    .map((g) => idOf((g as { subject?: unknown }).subject))
    .filter(Boolean) as string[]
  return [...new Set(ids)]
}

/** Published, active, grant-scoped rows for non-superAdmin readers. */
async function grantScopedRead(
  req: PayloadRequest,
  requirePublished: boolean,
): Promise<Where | boolean> {
  const actor = actorFromReq(req)
  if (!actor) return false
  if (actor.role === 'superAdmin') return true
  if (!actor.organizationId) return false
  const subjectIds = await liveGrantSubjectIds(req, actor.organizationId)
  if (!subjectIds || subjectIds.length === 0) return false
  const conditions: Where[] = [{ subject: { in: subjectIds } }, { isActive: { equals: true } }]
  if (requirePublished) conditions.push({ status: { equals: 'published' } })
  return { and: conditions } as Where
}

export const Lectures: CollectionConfig = {
  slug: 'lectures',
  admin: { useAsTitle: 'title', group: 'Content', defaultColumns: ['title', 'subject', 'sequence', 'isActive'] },
  fields: [
    { name: 'title', type: 'text', required: true },
    { name: 'subject', type: 'relationship', relationTo: 'subjects', required: true },
    { name: 'sequence', type: 'number', required: true, defaultValue: 1, min: 1 },
    { name: 'description', type: 'textarea' },
    { name: 'isActive', type: 'checkbox', defaultValue: true },
  ],
  access: {
    read: ({ req }) => grantScopedRead(req, false),
    create: superAdminOnly,
    update: superAdminOnly,
    delete: superAdminOnly,
  },
}

export const LearningContents: CollectionConfig = {
  slug: 'learningContents',
  admin: {
    useAsTitle: 'slug',
    group: 'Content',
    defaultColumns: ['slug', 'kind', 'status', 'subject', 'revision', 'isActive'],
  },
  fields: [
    { name: 'slug', type: 'text', required: true, unique: true },
    {
      name: 'kind',
      type: 'select',
      required: true,
      options: [
        { label: 'Lecture', value: 'lecture' },
        { label: 'Notes', value: 'notes' },
        { label: 'Quiz', value: 'quiz' },
        { label: 'Past paper', value: 'paper' },
      ],
    },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'draft',
      options: [
        { label: 'Draft', value: 'draft' },
        { label: 'In review', value: 'in review' },
        { label: 'Published', value: 'published' },
      ],
      admin: { description: 'Only published items reach students. Publishing snapshots the document and bumps the revision.' },
    },
    { name: 'title', type: 'text', required: true },
    {
      name: 'subject',
      type: 'relationship',
      relationTo: 'subjects',
      admin: { readOnly: true, description: 'Resolved automatically from the document.' },
    },
    {
      name: 'topic',
      type: 'relationship',
      relationTo: 'topics',
      admin: { readOnly: true, description: 'Resolved automatically from the document topic label, when it matches a topic.' },
    },
    {
      name: 'lecture',
      type: 'relationship',
      relationTo: 'lectures',
      admin: { readOnly: true, description: 'Resolved automatically from the document lecture label.' },
    },
    { name: 'year', type: 'number', admin: { readOnly: true, description: 'Papers only: resolved from the document.' } },
    {
      name: 'sourceFile',
      type: 'relationship',
      relationTo: 'media',
      admin: { description: 'Original file the material was worked from (stored in Cloudinary when configured, else locally).' },
    },
    {
      name: 'document',
      type: 'json',
      required: true,
      admin: {
        description:
          'Versioned content document (schema elite-exam-prep/learning-content v1). Validated on save; quiz answer keys live here and are never sent to students. Prefer the Import learning content view for JSON files.',
      },
      access: { read: ({ req }) => req.user?.role === 'superAdmin' || req.user?.role === 'orgAdmin' || req.user?.role === 'teacher' },
    },
    {
      name: 'publishedSnapshot',
      type: 'json',
      admin: { readOnly: true, description: 'Immutable snapshot taken at publish time. This is what students see.' },
      access: { read: ({ req }) => req.user?.role === 'superAdmin' || req.user?.role === 'orgAdmin' || req.user?.role === 'teacher' },
    },
    { name: 'revision', type: 'number', required: true, defaultValue: 0, min: 0, admin: { readOnly: true } },
    { name: 'publishedAt', type: 'date', admin: { readOnly: true } },
    { name: 'isActive', type: 'checkbox', defaultValue: true, admin: { description: 'Soft delete: uncheck to withdraw content without deleting history.' } },
  ],
  hooks: {
    beforeChange: [
      async ({ data, operation, originalDoc, req }) => {
        if (!data) return data
        const previous = originalDoc as unknown as Record<string, unknown> | undefined
        // Validate + resolve placement whenever a document is supplied.
        if (data.document !== undefined) {
          const { content, issues } = validateLearningContent(data.document)
          if (!content) throw new Error(`Invalid learning content: ${issues.join('; ')}`)
          if (data.kind && content.kind !== data.kind) {
            throw new Error('The document kind must match the Kind field.')
          }
          data.kind = content.kind
          data.title = content.title
          // Resolve subject / lecture / topic from the curriculum.
          const subjects: any[] = (
            await req.payload.find({ collection: 'subjects', limit: 500, depth: 1, overrideAccess: true })
          ).docs
          const lectures: any[] = (
            await req.payload.find({ collection: 'lectures', limit: 500, depth: 0, overrideAccess: true })
          ).docs
          const placement = resolvePlacement(
            content,
            subjects.map((s) => ({
              id: String(s.id),
              name: s.name,
              qualificationName: typeof s.qualification === 'object' ? s.qualification?.name : null,
            })),
            lectures.map((l) => ({ id: String(l.id), subjectId: idOf(l.subject) ?? '', title: l.title })),
          )
          if (!placement.subjectId || placement.issue) throw new Error(placement.issue ?? 'Could not resolve the document subject.')
          data.subject = placement.subjectId
          data.lecture = placement.lectureId ?? null
          if (content.topic) {
            const topics: any[] = (
              await req.payload.find({
                collection: 'topics',
                where: { subject: { equals: placement.subjectId } },
                limit: 500,
                depth: 0,
                overrideAccess: true,
              })
            ).docs
            const match = topics.find((t) => t.name.trim().toLowerCase() === content.topic!.trim().toLowerCase())
            data.topic = match ? String(match.id) : null
          }
          if (content.kind === 'paper') data.year = content.year
          if (!data.slug) data.slug = slugifyLearningContent(content.title, content.kind)
        }
        // Publish / unpublish transitions. Publishing snapshots the
        // document and bumps the revision — also when a published
        // document is edited, so the snapshot students see always
        // matches the published document.
        const wasPublished = previous?.status === 'published'
        const nowPublished = data.status === 'published'
        if (nowPublished) {
          const doc = (data.document ?? previous?.document) as LearningContentDocument | undefined
          if (!doc) throw new Error('A document is required to publish.')
          const changed =
            data.document !== undefined &&
            JSON.stringify(data.document) !== JSON.stringify(previous?.publishedSnapshot ?? null)
          if (!wasPublished || changed) {
            const { content, issues } = validateLearningContent(doc)
            if (!content) throw new Error(`Invalid learning content: ${issues.join('; ')}`)
            data.publishedSnapshot = content
            data.revision = (typeof previous?.revision === 'number' ? previous.revision : 0) + 1
            data.publishedAt = new Date().toISOString()
          }
        } else if (wasPublished) {
          data.publishedSnapshot = null
          data.publishedAt = null
        }
        return data
      },
    ],
    afterChange: [
      async ({ doc, previousDoc, req }: any) => {
        const wasPublished = previousDoc?.status === 'published'
        if (doc?.status === 'published' && !wasPublished) {
          await writeAuditLog(req.payload, {
            ...auditContext(req),
            organizationId: null,
            action: 'content.published',
            targetType: 'learningContents',
            targetId: String(doc.id),
            before: { status: previousDoc?.status ?? null },
            after: { status: 'published', slug: doc.slug },
          })
        }
        return doc
      },
    ],
  },
  access: {
    read: ({ req }) => grantScopedRead(req, true),
    create: superAdminOnly,
    update: superAdminOnly,
    delete: superAdminOnly,
  },
}

const historyRead = async ({ req }: { req: PayloadRequest }): Promise<Where | boolean> => {
  const actor = actorFromReq(req)
  if (!actor) return false
  if (actor.role === 'superAdmin') return true
  if (actor.role === 'student') return { user: { equals: actor.id } } as Where
  const ids = await userIdsInScope(req)
  if (!ids) return false
  return { user: { in: ids } } as Where
}

export const QuizAttempts: CollectionConfig = {
  slug: 'quizAttempts',
  admin: { useAsTitle: 'title', group: 'Learning', defaultColumns: ['user', 'content', 'score', 'total', 'attemptedAt'] },
  fields: [
    { name: 'user', type: 'relationship', relationTo: 'users', required: true },
    { name: 'content', type: 'relationship', relationTo: 'learningContents', required: true },
    { name: 'clientAttemptId', type: 'text', admin: { description: 'Client-generated UUID for idempotent replays, when supplied.' } },
    { name: 'revision', type: 'number', required: true, min: 0 },
    { name: 'title', type: 'text', required: true, admin: { description: 'Snapshot of the quiz title at attempt time.' } },
    { name: 'subject', type: 'text', admin: { description: 'Snapshot of the quiz subject label at attempt time.' } },
    { name: 'score', type: 'number', required: true, min: 0 },
    { name: 'total', type: 'number', required: true, min: 0 },
    { name: 'answers', type: 'json', admin: { description: 'Option indices chosen, in question order.' } },
    { name: 'attemptedAt', type: 'date', required: true },
  ],
  access: {
    read: historyRead,
    create: superAdminOnly,
    update: superAdminOnly,
    delete: superAdminOnly,
  },
}

export const Completions: CollectionConfig = {
  slug: 'completions',
  admin: { useAsTitle: 'content', group: 'Learning', defaultColumns: ['user', 'content', 'revision', 'completedAt'] },
  fields: [
    { name: 'user', type: 'relationship', relationTo: 'users', required: true },
    { name: 'content', type: 'relationship', relationTo: 'learningContents', required: true },
    { name: 'revision', type: 'number', required: true, min: 0 },
    { name: 'completedAt', type: 'date', required: true },
  ],
  access: {
    read: historyRead,
    create: superAdminOnly,
    update: superAdminOnly,
    delete: superAdminOnly,
  },
}
