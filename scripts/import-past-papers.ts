/**
 * Past-paper importer — `npm run import:past-papers`.
 *
 * Reads partner subject JSON from a local directory OUTSIDE the repo
 * (PAST_PAPERS_JSON_DIR, or --dir <path>), or a single file (--file).
 * The partner JSON is never committed to this repo. Re-runs are
 * safe: rows dedupe by paperKey and report created / updated /
 * skipped counts. Everything is imported as draft for super-admin
 * review, and QP↔MS pairs are linked after import.
 *
 *   PAST_PAPERS_JSON_DIR=/path/to/partner/data npm run import:past-papers
 *   npm run import:past-papers -- --dir /path/to/partner/data --codes 9709 --dry-run
 *   npm run import:past-papers -- --file /path/to/9709.json
 *
 * Never run against the live (Neon) database without the operator
 * explicitly choosing that DATABASE_URI — this script writes rows.
 * The partner seed script must never be run against any database.
 */
import './load-env'
import { readFile } from 'node:fs/promises'
import { getPayload } from 'payload'
import config from '../payload.config'
import { mapSubjectFiles, parseSubjectFile, readSubjectFiles, upsertPastPapers } from '../src/lib/past-paper-import'

async function main() {
  const args = process.argv.slice(2)
  const dryRun = args.includes('--dry-run')
  const dirIdx = args.indexOf('--dir')
  const fileIdx = args.indexOf('--file')
  const codesIdx = args.indexOf('--codes')
  const dir = dirIdx >= 0 ? args[dirIdx + 1] : process.env.PAST_PAPERS_JSON_DIR
  const file = fileIdx >= 0 ? args[fileIdx + 1] : undefined
  const codes = codesIdx >= 0 ? new Set(args[codesIdx + 1].split(',').map((c) => c.trim()).filter(Boolean)) : null

  if (!dir && !file) {
    console.error(
      'No source: set PAST_PAPERS_JSON_DIR (a directory outside the repo) or pass --dir <path> / --file <path>.',
    )
    process.exit(1)
  }

  let files
  if (file) {
    const { file: parsed, error } = parseSubjectFile(JSON.parse(await readFile(file, 'utf8')))
    if (!parsed || error) {
      console.error(`[past-papers] ${file}: ${error ?? 'invalid shape.'}`)
      process.exit(1)
    }
    files = [parsed]
  } else {
    const read = readSubjectFiles(dir!)
    for (const e of read.errors) console.warn(`[past-papers] Skipping file: ${e}`)
    files = read.files
  }
  if (codes) files = files.filter((f) => codes.has(f.code))
  if (files.length === 0) {
    console.error('[past-papers] No subject files found to import.')
    process.exit(1)
  }
  for (const f of files) {
    console.log(`[past-papers] ${f.code} ${f.name}: ${f.papers.length} papers`)
  }

  const payload = await getPayload({ config })
  const subjects: any[] = (
    await payload.find({ collection: 'subjects', limit: 100, depth: 0, overrideAccess: true })
  ).docs
  const liveSubjects = new Map(subjects.map((s) => [String(s.slug), String(s.id)]))

  const { mapped, skipped } = mapSubjectFiles(files, liveSubjects)
  console.log(`[past-papers] Mapped ${mapped.length}, skipped ${skipped.length}.`)
  for (const s of skipped.slice(0, 20)) console.warn(`[past-papers] Skipped ${s.filename}: ${s.reason}`)
  if (skipped.length > 20) console.warn(`[past-papers] …and ${skipped.length - 20} more skipped rows.`)

  if (dryRun) {
    console.log('[past-papers] Dry run — nothing written.')
    process.exit(0)
  }
  const outcome = await upsertPastPapers(payload as never, mapped)
  outcome.skipped = skipped.length
  outcome.skippedReasons = skipped
  console.log(
    `[past-papers] Done: ${outcome.created} created, ${outcome.updated} updated, ${outcome.skipped} skipped, ${outcome.paired} QP/MS pairs linked.`,
  )
  process.exit(0)
}

main().catch((err) => {
  console.error('[past-papers] Failed:', err instanceof Error ? err.message : err)
  process.exit(1)
})
