import type { CollectionConfig, PayloadRequest, Where } from 'payload'
import { idOf } from '../lib/access-rules'
import { actorFromReq, superAdminOnly } from './helpers'

/**
 * Past-paper PDFs — one row per source PDF (a question paper OR its
 * mark scheme), from the partner's scraped CAIE data. This is NOT
 * the `papers` collection (one row per exam sitting, which
 * `questions.paper` links to — its semantics are unchanged) and
 * NOT authored `learningContents` kind='paper' (interactive
 * practice papers). Rows here link OUT to the source PDF and the
 * PDF itself is never re-hosted (licensing: link only).
 *
 * Access follows the study-content grant pattern
 * (src/collections/StudyContent.ts `grantScopedRead`): students see
 * only published, active rows for subjects covered by a live grant
 * of their own organization; orgAdmins/teachers read active rows
 * for grant-covered subjects including drafts; superAdmin-only
 * writes. `extractedText` is readable by superAdmins ONLY via
 * field-level access — it is raw source material that feeds the
 * OCR flow; students get metadata + sourceUrl, never the dump.
 * The OCR bridge reads it through the Payload REST API as a
 * superAdmin (see src/components/admin/OcrImport.tsx): open a
 * paper at /admin/ocr?pastPaper=<id> to prefill the OCR review
 * screen with its extracted text instead of re-OCRing a PDF.
 *
 * Rows are seeded/imported as draft for super-admin review.
 * Soft delete: set `isActive` to false.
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
  const ids = grants.docs.map((g) => idOf((g as { subject?: unknown }).subject)).filter(Boolean) as string[]
  return [...new Set(ids)]
}

async function grantScopedRead(req: PayloadRequest): Promise<Where | boolean> {
  const actor = actorFromReq(req)
  if (!actor) return false
  if (actor.role === 'superAdmin') return true
  if (actor.role !== 'student' && actor.role !== 'orgAdmin' && actor.role !== 'teacher') return false
  if (!actor.organizationId) return false
  const subjectIds = await liveGrantSubjectIds(req, actor.organizationId)
  if (!subjectIds || subjectIds.length === 0) return false
  const conditions: Where[] = [{ subject: { in: subjectIds } }, { isActive: { equals: true } }]
  if (actor.role === 'student') conditions.push({ status: { equals: 'published' } })
  return { and: conditions } as Where
}

const superAdminFieldRead = ({ req }: { req: PayloadRequest }): boolean =>
  (req.user as { role?: string } | undefined)?.role === 'superAdmin'

export const PastPapers: CollectionConfig = {
  slug: 'pastPapers',
  admin: {
    useAsTitle: 'title',
    group: 'Content',
    defaultColumns: ['title', 'subject', 'year', 'session', 'type', 'paperNumber', 'status'],
    description:
      'One row per source PDF (question paper or mark scheme). PDFs are linked, never re-hosted. To extract questions from a paper without re-OCRing it, open /admin/ocr?pastPaper=<id> with the row id.',
  },
  fields: [
    { name: 'title', type: 'text', required: true },
    { name: 'slug', type: 'text', required: true, unique: true, index: true, admin: { position: 'sidebar', description: 'URL-safe, generated from the filename, e.g. 9709-s26-qp-11.' } },
    { name: 'subject', type: 'relationship', relationTo: 'subjects', required: true, index: true },
    { name: 'year', type: 'number', required: true, min: 2000, max: 2100, index: true },
    {
      name: 'session',
      type: 'select',
      required: true,
      index: true,
      options: [
        { label: 'May/June', value: 'may-june' },
        { label: 'Oct/Nov', value: 'oct-nov' },
        { label: 'Feb/March', value: 'feb-march' },
      ],
    },
    {
      name: 'type',
      type: 'select',
      required: true,
      index: true,
      options: [
        { label: 'Question Paper', value: 'qp' },
        { label: 'Mark Scheme', value: 'ms' },
      ],
    },
    { name: 'paperNumber', type: 'number', required: true, min: 1, max: 6 },
    {
      name: 'variant',
      type: 'number',
      min: 1,
      max: 8,
      admin: { description: 'Leave empty when the paper has no variant — do not invent one.' },
    },
    { name: 'filename', type: 'text', required: true, unique: true, admin: { description: 'Original PDF filename, e.g. 9709_s26_qp_11.pdf.' } },
    {
      name: 'paperKey',
      type: 'text',
      required: true,
      unique: true,
      index: true,
      admin: { readOnly: true, position: 'sidebar', description: 'Dedup key: {code}-{year}-{session}-{type}-{paperNumber}-{variant|none}.' },
    },
    {
      name: 'sourceUrl',
      type: 'text',
      required: true,
      admin: { description: 'Link to the source PDF. Students open the paper through this link; the PDF is not hosted by us.' },
    },
    {
      name: 'pairedPaper',
      type: 'relationship',
      relationTo: 'pastPapers',
      admin: { description: 'The matching paper on the other side: for a QP, its mark scheme; for an MS, its question paper. Set by the importer.' },
    },
    { name: 'pages', type: 'number', min: 1, admin: { position: 'sidebar' } },
    { name: 'charCount', type: 'number', label: 'Extracted text length (chars)', min: 0, admin: { position: 'sidebar' } },
    { name: 'lowText', type: 'checkbox', defaultValue: false, admin: { position: 'sidebar', description: 'True if the PDF yielded very little extractable text.' } },
    {
      name: 'extractedText',
      type: 'textarea',
      // Payload textareas default to maxLength 40000; the longest
      // partner paper is 118,612 chars, so 200,000 covers all of
      // them with room for future papers.
      maxLength: 200000,
      access: { read: superAdminFieldRead },
      admin: {
        description:
          'Full text extracted from the PDF. SuperAdmins only — students never receive it. Used for search and for question extraction via /admin/ocr. Do not edit by hand; it can be 80k+ characters.',
      },
    },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'draft',
      options: [
        { label: 'Draft', value: 'draft' },
        { label: 'Published', value: 'published' },
      ],
      admin: { position: 'sidebar', description: 'Imported as draft, reviewed, then published. Drafts are hidden from students.' },
    },
    { name: 'isActive', type: 'checkbox', defaultValue: true, admin: { description: 'Soft delete: uncheck to withdraw without deleting history.' } },
  ],
  access: {
    read: ({ req }) => grantScopedRead(req),
    create: superAdminOnly,
    update: superAdminOnly,
    delete: superAdminOnly,
  },
}
