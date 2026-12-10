/**
 * Past-paper PDFs (the partner's per-PDF records) — pure and
 * unit-tested.
 *
 * This is a DIFFERENT thing from two lookalikes already in the app,
 * and the names must not be conflated:
 * - `papers` (src/collections/Curriculum.ts): one row per exam
 *   sitting, which `questions.paper` links to. Untouched here.
 * - `learningContents` kind='paper': authored practice papers
 *   (JSON documents with questions/subparts) that students work
 *   through in /app/study. Untouched here.
 * - `pastPapers` (this module + src/collections/PastPapers.ts):
 *   one row per source PDF (a question paper OR its mark scheme),
 *   linking out to the publisher's PDF. Students browse metadata
 *   only; they never receive the extracted text dump.
 *
 * Partner facts verified against the extracted copy (Dec 2026):
 * 17 subject files, 2,291 papers; the JSON `level` field wrongly
 * says "O Level" for the 97xx A-Level files, so level is derived
 * from the syllabus code. Values in the JSON are strings
 * (year/paper/variant/chars), so every numeric field is coerced.
 * The 2059/3247 filename fix (paper 0 in the scraper data) is kept
 * in parsePaperVariant with a comment, although both codes are
 * non-maths and are never imported into this app.
 */

export type PastPaperSession = 'may-june' | 'oct-nov' | 'feb-march'
export type PastPaperType = 'qp' | 'ms'
export type PastPaperStatus = 'draft' | 'published'

export const PAST_PAPER_SESSIONS: PastPaperSession[] = ['may-june', 'oct-nov', 'feb-march']

export function sessionLabel(session: PastPaperSession): string {
  if (session === 'may-june') return 'May/June'
  if (session === 'feb-march') return 'Feb/March'
  return 'Oct/Nov'
}

/** Session order for grouping: May/June, then Oct/Nov, then Feb/March. */
export const SESSION_ORDER: Record<PastPaperSession, number> = {
  'may-june': 0,
  'oct-nov': 1,
  'feb-march': 2,
}

/**
 * Level derived from the syllabus code — never from the JSON
 * `level` field, which says "O Level" even for A-Level files
 * (9700–9709). Codes starting 97 are A Level; everything else in
 * the scraped data is O Level.
 */
export function levelForCode(code: string): 'a-level' | 'o-level' {
  return code.startsWith('97') ? 'a-level' : 'o-level'
}

/**
 * Explicit code -> live-subject mapping, maths codes ONLY. A code
 * maps to a live subject slug, or to null when the maths subject
 * has no row in the live curriculum yet: 4024 (Mathematics D) and
 * 4037 (Additional Mathematics) are real maths syllabuses, but the
 * live curriculum only has A-Level, IGCSE and IB Mathematics, and
 * mapping them onto a different syllabus would mislabel the
 * papers. Null means the importer SKIPS those papers with a logged
 * reason. Non-maths codes are not in this map at all and are
 * skipped as unknown. Never auto-create subjects or grants from
 * partner data.
 */
export const PAST_PAPER_SUBJECT_SLUGS: Record<string, string | null> = {
  '9709': 'a-level-mathematics',
  '4024': null,
  '4037': null,
}

export interface PastPaperSubjectResolution {
  /** Live subject id, or null when the paper must be skipped. */
  subjectId: string | null
  /** Human-readable reason when skipped; null when resolved. */
  skipReason: string | null
  /** Level derived from the code (see levelForCode). */
  level: 'a-level' | 'o-level'
}

export function resolvePastPaperSubject(
  code: string,
  liveSubjects: ReadonlyMap<string, string>,
): PastPaperSubjectResolution {
  const level = levelForCode(code)
  if (!(code in PAST_PAPER_SUBJECT_SLUGS)) {
    return { subjectId: null, skipReason: `Non-maths subject code "${code}" — not imported.`, level }
  }
  const slug = PAST_PAPER_SUBJECT_SLUGS[code]
  if (slug === null) {
    return {
      subjectId: null,
      skipReason: `Maths code "${code}" has no matching subject in the live curriculum — not imported.`,
      level,
    }
  }
  const subjectId = liveSubjects.get(slug)
  if (!subjectId) {
    return { subjectId: null, skipReason: `Live subject "${slug}" (code ${code}) is not in the seeded curriculum.`, level }
  }
  return { subjectId, skipReason: null, level }
}

function toInt(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.trunc(value)
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value.trim())
    return Number.isFinite(n) ? Math.trunc(n) : null
  }
  return null
}

function toBool(value: unknown): boolean {
  if (typeof value === 'boolean') return value
  if (typeof value === 'string') return value.trim().toLowerCase() === 'true'
  return false
}

const NO_VARIANT_CODES = new Set(['2059', '3247'])

/**
 * Paper number / variant for one scraped row.
 *
 * For 2059 (Pakistan Studies) and 3247 (Urdu) the scraper stored
 * paper: 0 for QPs and variant: null for mark schemes, so the
 * filename is the truth: `2059_s26_qp_01.pdf` is Paper 1 with no
 * variant, `2059_s26_ms_1.pdf` is Paper 1 with no variant. Both
 * codes are non-maths and are never imported here; the fix is
 * kept so the mapping code stays correct if they ever are.
 * Everywhere else the scraper's paper/variant are trusted.
 */
export function parsePaperVariant(
  code: string,
  filename: string,
  scrapedPaper: unknown,
  scrapedVariant: unknown,
): { paperNumber: number; variant: number | null } {
  if (NO_VARIANT_CODES.has(code)) {
    const match = filename.match(/_(\d+)\.pdf$/)
    const paperNumber = match ? parseInt(match[1], 10) : (toInt(scrapedPaper) ?? 0)
    return { paperNumber, variant: null }
  }
  return { paperNumber: toInt(scrapedPaper) ?? 0, variant: toInt(scrapedVariant) }
}

export function paperKeyFor(
  code: string,
  year: number,
  session: string,
  type: string,
  paperNumber: number,
  variant: number | null,
): string {
  return `${code}-${year}-${session}-${type}-${paperNumber}-${variant ?? 'none'}`
}

/** Pairing key: the same sitting without the qp/ms type, so a QP finds its MS. */
export function pairKeyFor(
  code: string,
  year: number,
  session: string,
  paperNumber: number,
  variant: number | null,
): string {
  return `${code}-${year}-${session}-${paperNumber}-${variant ?? 'none'}`
}

export function slugForFilename(filename: string): string {
  return filename
    .toLowerCase()
    .replace(/\.pdf$/i, '')
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

export function titleForPastPaper(opts: {
  subjectName: string
  year: number
  session: PastPaperSession
  paperNumber: number
  variant: number | null
  type: PastPaperType
}): string {
  const variantPart = opts.variant ? ` Variant ${opts.variant}` : ''
  const typeLabel = opts.type === 'qp' ? 'Question Paper' : 'Mark Scheme'
  return `${opts.subjectName} — ${sessionLabel(opts.session)} ${opts.year} — Paper ${opts.paperNumber}${variantPart} (${typeLabel})`
}

/** One scraped paper row, as it arrives in the partner JSON (stringly typed). */
export interface ScrapedPaperRow {
  filename?: unknown
  year?: unknown
  session?: unknown
  type?: unknown
  paper?: unknown
  variant?: unknown
  pages?: unknown
  chars?: unknown
  low_text?: unknown
  source_url?: unknown
  text?: unknown
}

export interface MappedPastPaper {
  title: string
  slug: string
  subject: string
  year: number
  session: PastPaperSession
  type: PastPaperType
  paperNumber: number
  variant: number | null
  filename: string
  paperKey: string
  sourceUrl: string
  pages: number | null
  charCount: number
  lowText: boolean
  extractedText: string | null
  status: 'draft'
  isActive: boolean
  /** Internal only: never stored. Used for QP↔MS pairing after import. */
  pairKey: string
  /** Internal only: syllabus code, for grouping/reporting. */
  code: string
}

export interface SkippedPaper {
  filename: string
  reason: string
}

const MAX_EXTRACTED_TEXT = 200000

/**
 * Map one scraped row to a pastPapers document, or skip it with a
 * reason. Skips (never partial creates): unknown session/type,
 * unresolvable paper number, bad source URL, or extracted text
 * longer than the field allows (longest real paper is 118,612
 * chars, so this should not trigger on partner data — it guards
 * against a corrupt row silently truncating source text).
 */
export function mapScrapedPaper(
  raw: ScrapedPaperRow,
  opts: { code: string; subjectId: string; subjectName: string },
): { paper: MappedPastPaper | null; skipped?: SkippedPaper } {
  const filename = typeof raw.filename === 'string' ? raw.filename.trim() : ''
  if (!filename) return { paper: null, skipped: { filename: '(missing)', reason: 'Missing filename.' } }
  const year = toInt(raw.year)
  if (year === null || year < 2000 || year > 2100) {
    return { paper: null, skipped: { filename, reason: `Invalid year "${String(raw.year)}".` } }
  }
  const session = String(raw.session ?? '')
  if (!PAST_PAPER_SESSIONS.includes(session as PastPaperSession)) {
    return { paper: null, skipped: { filename, reason: `Unknown session "${session}".` } }
  }
  const type = String(raw.type ?? '')
  if (type !== 'qp' && type !== 'ms') {
    return { paper: null, skipped: { filename, reason: `Unknown type "${type}".` } }
  }
  const { paperNumber, variant } = parsePaperVariant(opts.code, filename, raw.paper, raw.variant)
  if (paperNumber < 1 || paperNumber > 6) {
    return { paper: null, skipped: { filename, reason: `Invalid paper number ${paperNumber}.` } }
  }
  if (variant !== null && (variant < 1 || variant > 8)) {
    return { paper: null, skipped: { filename, reason: `Invalid variant ${variant}.` } }
  }
  const sourceUrl = typeof raw.source_url === 'string' ? raw.source_url.trim() : ''
  if (!/^https?:\/\//.test(sourceUrl)) {
    return { paper: null, skipped: { filename, reason: 'Missing or invalid sourceUrl.' } }
  }
  const extractedText = typeof raw.text === 'string' && raw.text.length > 0 ? raw.text : null
  if (extractedText !== null && extractedText.length > MAX_EXTRACTED_TEXT) {
    return {
      paper: null,
      skipped: { filename, reason: `Extracted text is ${extractedText.length} chars, over the ${MAX_EXTRACTED_TEXT} limit.` },
    }
  }
  const pages = toInt(raw.pages)
  const charCount = toInt(raw.chars) ?? extractedText?.length ?? 0
  const typedSession = session as PastPaperSession
  const typedType = type as PastPaperType
  return {
    paper: {
      title: titleForPastPaper({
        subjectName: opts.subjectName,
        year,
        session: typedSession,
        paperNumber,
        variant,
        type: typedType,
      }),
      slug: slugForFilename(filename),
      subject: opts.subjectId,
      year,
      session: typedSession,
      type: typedType,
      paperNumber,
      variant,
      filename,
      paperKey: paperKeyFor(opts.code, year, typedSession, typedType, paperNumber, variant),
      sourceUrl,
      pages: pages !== null && pages >= 1 ? pages : null,
      charCount,
      lowText: toBool(raw.low_text),
      extractedText,
      status: 'draft',
      isActive: true,
      pairKey: pairKeyFor(opts.code, year, typedSession, paperNumber, variant),
      code: opts.code,
    },
  }
}

/** Strip the extracted-text dump for any reader who is not a superAdmin. */
export function projectPastPaperForReader<T extends Record<string, unknown>>(
  paper: T,
  role: string | null | undefined,
): T {
  if (role === 'superAdmin') return paper
  const copy: Record<string, unknown> = { ...paper }
  delete copy.extractedText
  return copy as T
}

// --- Student browse grouping -------------------------------------------------

export interface PastPaperBrowseRow {
  id: string
  title: string
  year: number
  session: PastPaperSession
  type: PastPaperType
  paperNumber: number
  variant: number | null
  filename: string
  sourceUrl: string
  pages: number | null
  /** Id of the paired paper, when the pair exists and is published. */
  pairedPaperId: string | null
  /** Source URL of the paired paper, when the pair exists and is published. */
  pairedSourceUrl: string | null
}

export interface PastPaperSessionGroup {
  year: number
  session: PastPaperSession
  sessionLabel: string
  papers: PastPaperBrowseRow[]
}

export interface PastPaperYearGroup {
  year: number
  sessions: PastPaperSessionGroup[]
}

/**
 * Group browse rows by year (newest first), then session
 * (May/June, Oct/Nov, Feb/March). Within a session, papers sort
 * by paper number, variant, then question paper before mark
 * scheme. QP/MS pairing is resolved by the caller into
 * pairedPaperId/pairedSourceUrl; grouping never invents a pair.
 */
export function groupPastPapers(rows: PastPaperBrowseRow[]): PastPaperYearGroup[] {
  const byYear = new Map<number, Map<PastPaperSession, PastPaperBrowseRow[]>>()
  for (const row of rows) {
    let sessions = byYear.get(row.year)
    if (!sessions) {
      sessions = new Map()
      byYear.set(row.year, sessions)
    }
    const list = sessions.get(row.session) ?? []
    list.push(row)
    sessions.set(row.session, list)
  }
  const sortedRows = (list: PastPaperBrowseRow[]): PastPaperBrowseRow[] =>
    [...list].sort(
      (a, b) =>
        a.paperNumber - b.paperNumber ||
        (a.variant ?? 0) - (b.variant ?? 0) ||
        (a.type === b.type ? 0 : a.type === 'qp' ? -1 : 1) ||
        a.filename.localeCompare(b.filename),
    )
  return [...byYear.keys()]
    .sort((a, b) => b - a)
    .map((year) => {
      const sessions = byYear.get(year)!
      return {
        year,
        sessions: [...sessions.keys()]
          .sort((a, b) => SESSION_ORDER[a] - SESSION_ORDER[b])
          .map((s) => ({ year, session: s, sessionLabel: sessionLabel(s), papers: sortedRows(sessions.get(s)!) })),
      }
    })
}

/** One-line label for a browse row, e.g. "Paper 1 · Variant 2 — Question paper". */
export function browseRowLabel(row: Pick<PastPaperBrowseRow, 'paperNumber' | 'variant' | 'type'>): string {
  const variantPart = row.variant ? ` · Variant ${row.variant}` : ''
  return `Paper ${row.paperNumber}${variantPart} — ${row.type === 'qp' ? 'Question paper' : 'Mark scheme'}`
}
