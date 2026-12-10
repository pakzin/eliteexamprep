import { NextResponse, type NextRequest } from 'next/server'
import { getSessionUser } from '@/lib/auth'
import { mapQuestion, normalizeSlug, type LookupMaps } from '@/lib/import-mapper'
import { getPayloadClient } from '@/lib/payload'
import { parseCsvQuestions } from '@/lib/question-import'
import { z } from 'zod'

const importSchema = z.object({
  format: z.enum(['csv', 'json']),
  data: z.string().min(1, 'Upload or paste the import file.').max(2_000_000),
  confirm: z.boolean().default(false),
  // Batch provenance, used by the OCR save flow
  // (/admin/ocr?pastPaper=<id>): when supplied, every question
  // saved by this batch links to that pastPapers row. It must be
  // an existing row — never invented — and it is ignored on
  // preview (confirm=false). It does not publish anything.
  pastPaperId: z.string().min(1).optional(),
})

/**
 * POST /api/app/questions/import — superAdmin only, two-phase:
 * preview (confirm=false) validates every row with the same Zod
 * schemas and mapper as the seed, highlighting errors; confirm
 * (confirm=true) upserts by slug and reports created / updated /
 * skipped counts. JSON uses the seed file shape; CSV uses the
 * template columns (see src/lib/question-import.ts).
 */
export async function POST(request: NextRequest) {
  const user = await getSessionUser(request.headers)
  if (!user || user.role !== 'superAdmin') {
    return NextResponse.json({ error: 'Super admins only. Use the admin panel.' }, { status: 403 })
  }
  const body = await request.json().catch(() => null)
  const parsed = importSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues.map((i) => i.message).join('; ') }, { status: 400 })
  }
  const { format, data, confirm, pastPaperId } = parsed.data
  const payload = await getPayloadClient()

  if (pastPaperId) {
    const paper = await payload
      .findByID({ collection: 'pastPapers', id: pastPaperId, depth: 0, overrideAccess: true })
      .catch(() => null)
    if (!paper) {
      return NextResponse.json({ error: 'Unknown pastPaperId: no such past paper exists.' }, { status: 400 })
    }
  }

  let rawRows: Record<string, unknown>[] = []
  const parseErrors: { line: number; message: string }[] = []
  if (format === 'csv') {
    const csv = parseCsvQuestions(data)
    rawRows = csv.rows
    parseErrors.push(...csv.errors)
  } else {
    try {
      const json = JSON.parse(data)
      if (!Array.isArray(json)) {
        return NextResponse.json({ error: 'JSON imports must be an array of question objects.' }, { status: 400 })
      }
      rawRows = json as Record<string, unknown>[]
    } catch {
      return NextResponse.json({ error: 'Could not parse the JSON file.' }, { status: 400 })
    }
  }

  // Slug -> id lookups for topics and papers.
  const topics: any[] = (
    await payload.find({ collection: 'topics', limit: 1000, depth: 0, overrideAccess: true })
  ).docs
  const papers: any[] = (
    await payload.find({ collection: 'papers', limit: 500, depth: 0, overrideAccess: true })
  ).docs
  const lookups: LookupMaps = {
    qualifications: new Map(),
    boards: new Map(),
    subjects: new Map(),
    topics: new Map(topics.map((t) => [normalizeSlug(String(t.slug ?? '')), String(t.id)])),
    papers: new Map(papers.map((p) => [normalizeSlug(String(p.slug ?? '')), String(p.id)])),
  }

  const rows: { index: number; slug: string; valid: boolean; errors: string[]; preview: Record<string, unknown> | null }[] = []
  const valid: { slug: string; data: Record<string, unknown> }[] = []
  rawRows.forEach((raw, i) => {
    const { question, skipped } = mapQuestion(raw, lookups)
    const errors: string[] = []
    if (skipped) errors.push(skipped.reason)
    if (!question) {
      rows.push({ index: i + 1, slug: normalizeSlug(String(raw.slug ?? '')) || `(row ${i + 1})`, valid: false, errors, preview: null })
      return
    }
    const { images: _images, paper, ...rest } = question as unknown as Record<string, unknown> & { images: string[]; paper: string | null }
    void _images
    const doc: Record<string, unknown> = { ...rest }
    if (paper) doc.paper = paper
    if (pastPaperId) doc.pastPaper = pastPaperId
    // Skills arrive as plain strings; the collection stores array rows.
    if (Array.isArray(doc.skills)) {
      doc.skills = (doc.skills as string[]).map((skill) => ({ skill }))
    }
    rows.push({
      index: i + 1,
      slug: question.slug,
      valid: true,
      errors: [],
      // The preview carries the same tagging the confirm path writes
      // (see `doc` above): commandWord, skills and estimatedMinutes.
      // Keys are present even when a row has no value (null / empty
      // array) so the preview table can say so instead of guessing.
      preview: {
        slug: question.slug,
        topicSlug: raw.topicSlug ?? '',
        text: question.text,
        answerType: question.answerType,
        difficulty: question.difficulty,
        commandWord: question.commandWord ?? null,
        skills: question.skills ?? [],
        estimatedMinutes: question.estimatedMinutes ?? null,
      },
    })
    valid.push({ slug: question.slug, data: doc })
  })
  for (const e of parseErrors) {
    rows.push({ index: e.line, slug: `(row ${e.line})`, valid: false, errors: [e.message], preview: null })
  }
  rows.sort((a, b) => a.index - b.index)

  if (!confirm) {
    return NextResponse.json({
      rows,
      counts: { valid: valid.length, invalid: rows.length - valid.length, total: rows.length },
    })
  }

  let created = 0
  let updated = 0
  let skipped = rows.length - valid.length
  for (const item of valid) {
    const existing: any = await payload.find({
      collection: 'questions',
      where: { slug: { equals: item.slug } },
      limit: 1,
      depth: 0,
      overrideAccess: true,
    })
    try {
      if (existing.docs[0]) {
        await payload.update({ collection: 'questions', id: existing.docs[0].id, data: item.data as never, overrideAccess: true })
        updated++
      } else {
        await payload.create({ collection: 'questions', data: item.data as never, overrideAccess: true })
        created++
      }
    } catch (e) {
      skipped++
      rows.push({
        index: 0,
        slug: item.slug,
        valid: false,
        errors: [e instanceof Error ? e.message : 'Failed to save.'],
        preview: null,
      })
    }
  }
  return NextResponse.json({ created, updated, skipped, rows })
}
