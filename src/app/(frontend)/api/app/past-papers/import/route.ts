import { NextResponse, type NextRequest } from 'next/server'
import { getSessionUser } from '@/lib/auth'
import { getPayloadClient } from '@/lib/payload'
import { mapSubjectFiles, parseSubjectFile, upsertPastPapers } from '@/lib/past-paper-import'
import { z } from 'zod'

const importSchema = z.object({
  /** One partner subject file as a JSON string: { code, name, papers: [...] }. */
  data: z.string().min(1, 'Paste or upload a subject JSON file.').max(25_000_000),
  confirm: z.boolean().default(false),
})

/**
 * POST /api/app/past-papers/import — superAdmin only, two-phase.
 * preview (confirm=false) parses and maps one subject file and
 * reports how many rows would import and why the rest skip, writing
 * nothing; confirm (confirm=true) upserts by paperKey (draft) and
 * pairs QP↔MS, reporting created / updated / skipped / paired.
 * Bulk imports belong in scripts/import-past-papers.ts (directory
 * input, no JSON-in-a-request-body); this route is the small,
 * fixture-sized path and the one e2e exercises.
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
  let json: unknown
  try {
    json = JSON.parse(parsed.data.data)
  } catch {
    return NextResponse.json({ error: 'Could not parse the JSON file.' }, { status: 400 })
  }
  const { file, error } = parseSubjectFile(json)
  if (!file || error) {
    return NextResponse.json({ error }, { status: 422 })
  }
  const payload = await getPayloadClient()
  const subjects: any[] = (
    await payload.find({ collection: 'subjects', limit: 100, depth: 0, overrideAccess: true })
  ).docs
  const liveSubjects = new Map(subjects.map((s) => [String(s.slug), String(s.id)]))
  const { mapped, skipped } = mapSubjectFiles([file], liveSubjects)
  if (!parsed.data.confirm) {
    return NextResponse.json({
      code: file.code,
      name: file.name,
      wouldImport: mapped.length,
      skipped: skipped.length,
      skippedReasons: skipped.slice(0, 50),
      preview: mapped.slice(0, 10).map((m) => ({ title: m.title, paperKey: m.paperKey, filename: m.filename })),
    })
  }
  const outcome = await upsertPastPapers(payload as never, mapped)
  outcome.skipped = skipped.length
  outcome.skippedReasons = skipped
  return NextResponse.json(outcome)
}
