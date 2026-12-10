/**
 * Past-paper import — file parsing (pure) plus the Payload upsert /
 * pairing used by both the CLI script (scripts/import-past-papers.ts)
 * and the superAdmin-only import route
 * (src/app/(frontend)/api/app/past-papers/import/route.ts).
 *
 * Partner JSON is NOT committed to this repo (55MB uncompressed,
 * over the 16 MiB snapshot limit). Files are read from a local
 * directory OUTSIDE the repo named by PAST_PAPERS_JSON_DIR, or
 * pasted/uploaded through the route. Layout supported: <dir>/*.json
 * plus <dir>/text/*.json (the partner zip layout, where 4024.json
 * sits beside data/text/).
 *
 * Rules: dedupe by paperKey (re-runs are safe), resolve subjects
 * only via the explicit maths mapping in src/lib/past-papers.ts
 * (never auto-create subjects/grants), seed everything as draft,
 * pair QP↔MS after import. Skipped rows carry a reason and are
 * counted, never silently dropped.
 */

import { readdirSync, readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import type { Payload } from 'payload'
import { z } from 'zod'
import {
  mapScrapedPaper,
  resolvePastPaperSubject,
  type MappedPastPaper,
  type ScrapedPaperRow,
} from './past-papers'

const scrapedPaperSchema = z.object({
  filename: z.unknown(),
  year: z.unknown(),
  session: z.unknown(),
  type: z.unknown(),
  paper: z.unknown(),
  variant: z.unknown(),
  pages: z.unknown(),
  chars: z.unknown(),
  low_text: z.unknown(),
  source_url: z.unknown(),
  text: z.unknown(),
})

const subjectFileSchema = z.object({
  code: z.unknown(),
  name: z.unknown(),
  level: z.unknown().optional(),
  years: z.unknown().optional(),
  papers: z.array(scrapedPaperSchema),
})

export interface ParsedSubjectFile {
  code: string
  name: string
  papers: ScrapedPaperRow[]
  /** Rows that failed even shape validation (not passed to the mapper). */
  malformed: number
}

export function parseSubjectFile(value: unknown): { file: ParsedSubjectFile | null; error: string | null } {
  const parsed = subjectFileSchema.safeParse(value)
  if (!parsed.success) return { file: null, error: 'Subject file must have code, name and a papers array.' }
  const code = String(parsed.data.code ?? '').trim()
  const name = String(parsed.data.name ?? '').trim()
  if (!code || !name) return { file: null, error: 'Subject file needs a non-empty code and name.' }
  return {
    file: { code, name, papers: parsed.data.papers as ScrapedPaperRow[], malformed: 0 },
    error: null,
  }
}

/** Read every *.json subject file under a directory (plus text/*.json). */
export function readSubjectFiles(dir: string): { files: ParsedSubjectFile[]; errors: string[] } {
  const files: ParsedSubjectFile[] = []
  const errors: string[] = []
  const candidates = new Map<string, string>()
  for (const sub of ['', 'text']) {
    const folder = sub ? join(dir, sub) : dir
    if (!existsSync(folder)) continue
    for (const name of readdirSync(folder).filter((f) => f.endsWith('.json'))) {
      const full = join(folder, name)
      // One file per code: a top-level file wins over text/<same>.
      if (!candidates.has(name)) candidates.set(name, full)
    }
  }
  for (const [name, full] of [...candidates.entries()].sort()) {
    let json: unknown
    try {
      json = JSON.parse(readFileSync(full, 'utf8'))
    } catch {
      errors.push(`${name}: could not parse JSON.`)
      continue
    }
    const { file, error } = parseSubjectFile(json)
    if (!file || error) {
      errors.push(`${name}: ${error ?? 'invalid shape.'}`)
      continue
    }
    files.push(file)
  }
  return { files, errors }
}

export interface ImportOutcome {
  created: number
  updated: number
  skipped: number
  paired: number
  skippedReasons: { filename: string; reason: string }[]
}

/**
 * Map every row of every parsed file against the live subjects.
 * No database access: the caller supplies slug -> id for the live
 * subjects, so this stays unit-testable.
 */
export function mapSubjectFiles(
  files: ParsedSubjectFile[],
  liveSubjects: ReadonlyMap<string, string>,
): { mapped: MappedPastPaper[]; skipped: { filename: string; reason: string }[] } {
  const mapped: MappedPastPaper[] = []
  const skipped: { filename: string; reason: string }[] = []
  const seenKeys = new Set<string>()
  for (const file of files) {
    const resolution = resolvePastPaperSubject(file.code, liveSubjects)
    if (!resolution.subjectId) {
      for (const row of file.papers) {
        skipped.push({
          filename: typeof row.filename === 'string' ? row.filename : '(missing)',
          reason: resolution.skipReason ?? 'Subject could not be resolved.',
        })
      }
      continue
    }
    for (const row of file.papers) {
      const { paper, skipped: skip } = mapScrapedPaper(row, {
        code: file.code,
        subjectId: resolution.subjectId,
        subjectName: file.name,
      })
      if (!paper || skip) {
        skipped.push(skip ?? { filename: '(missing)', reason: 'Unmappable row.' })
        continue
      }
      if (seenKeys.has(paper.paperKey)) {
        skipped.push({ filename: paper.filename, reason: `Duplicate paperKey ${paper.paperKey} in this import run.` })
        continue
      }
      seenKeys.add(paper.paperKey)
      mapped.push(paper)
    }
  }
  return { mapped, skipped }
}

type PastPaperPayload = Pick<Payload, 'find' | 'create' | 'update'>

/** Upsert mapped rows by paperKey, then pair QP↔MS. Everything stays draft. */
export async function upsertPastPapers(
  payload: PastPaperPayload,
  mapped: MappedPastPaper[],
): Promise<ImportOutcome> {
  const outcome: ImportOutcome = { created: 0, updated: 0, skipped: 0, paired: 0, skippedReasons: [] }
  const byPairKey = new Map<string, { qp?: string; ms?: string }>()
  for (const paper of mapped) {
    const { pairKey, code: _code, ...data } = paper
    void _code
    const existing: any = await payload.find({
      collection: 'pastPapers',
      where: { paperKey: { equals: paper.paperKey } },
      limit: 1,
      depth: 0,
      overrideAccess: true,
    } as never)
    let id: string
    if (existing.docs[0]) {
      const updated: any = await payload.update({
        collection: 'pastPapers',
        id: existing.docs[0].id,
        data: data as never,
        overrideAccess: true,
      } as never)
      outcome.updated += 1
      id = String(updated.id)
    } else {
      const created: any = await payload.create({
        collection: 'pastPapers',
        data: data as never,
        overrideAccess: true,
      } as never)
      outcome.created += 1
      id = String(created.id)
    }
    const entry = byPairKey.get(pairKey) ?? {}
    if (paper.type === 'qp') entry.qp = id
    else entry.ms = id
    byPairKey.set(pairKey, entry)
  }
  // Pair each QP with its MS (and vice versa) where both sides exist.
  for (const entry of byPairKey.values()) {
    if (!entry.qp || !entry.ms) continue
    await payload.update({
      collection: 'pastPapers',
      id: entry.qp,
      data: { pairedPaper: entry.ms } as never,
      overrideAccess: true,
    } as never)
    await payload.update({
      collection: 'pastPapers',
      id: entry.ms,
      data: { pairedPaper: entry.qp } as never,
      overrideAccess: true,
    } as never)
    outcome.paired += 1
  }
  return outcome
}
