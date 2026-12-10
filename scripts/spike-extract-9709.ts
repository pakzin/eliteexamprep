/**
 * Extraction spike — READ-ONLY. Never writes to a database, never
 * publishes anything, never commits partner data.
 *
 * Runs the existing OCR parser (adapted for plain extractedText by
 * src/lib/past-paper-extraction.ts) over real 9709 question-paper
 * text from the partner files (PAST_PAPERS_JSON_DIR / --dir, the
 * same layout the past-paper importer reads), then runs the
 * frequency analysis from src/lib/question-importance.ts over the
 * parsed stems. Prints honest quality numbers and writes a JSON
 * report (--out, default /tmp/past-paper-spike-report.json).
 *
 * Candidates here are COUNTS, not saved questions: nothing leaves
 * this script except the report. Real questions still go through
 * the /admin/ocr review screen, where a human supplies the topic
 * and the correct answer from the mark scheme.
 *
 *   PAST_PAPERS_JSON_DIR=/path/to/partner/data npm run spike:extract-9709
 *   npm run spike:extract-9709 -- --dir /path/to/partner/data --years 2022-2026 --min-years 3
 */
import { writeFileSync } from 'node:fs'
import { extractCandidatesFromText, extractionFailures, summarizeExtraction } from '../src/lib/past-paper-extraction'
import { analyzeStemFrequency, DEFAULT_IMPORTANCE_MIN_YEARS } from '../src/lib/question-importance'
import { paperKeyFor, parsePaperVariant, type PastPaperSession, type PastPaperType } from '../src/lib/past-papers'
import { readSubjectFiles } from '../src/lib/past-paper-import'

const PRIVATE_USE = /[\uE000-\uF8FF\uFFFD]/

function parseArgs(): { dir?: string; codes: string[]; years: [number, number]; minYears: number; out: string } {
  const args = process.argv.slice(2)
  const pick = (flag: string): string | undefined => {
    const i = args.indexOf(flag)
    return i >= 0 ? args[i + 1] : undefined
  }
  const yearsArg = pick('--years') ?? '2022-2026'
  const [from, to] = yearsArg.split('-').map(Number)
  return {
    dir: pick('--dir') ?? process.env.PAST_PAPERS_JSON_DIR,
    codes: (pick('--codes') ?? '9709').split(',').map((c) => c.trim()).filter(Boolean),
    years: [from || 2022, to || 2026],
    minYears: Number(pick('--min-years') ?? DEFAULT_IMPORTANCE_MIN_YEARS) || DEFAULT_IMPORTANCE_MIN_YEARS,
    out: pick('--out') ?? '/tmp/past-paper-spike-report.json',
  }
}

function main(): void {
  const { dir, codes, years, minYears, out } = parseArgs()
  if (!dir) {
    console.error('No source: set PAST_PAPERS_JSON_DIR or pass --dir <path> (partner data, outside the repo).')
    process.exit(1)
  }
  const { files, errors } = readSubjectFiles(dir)
  for (const e of errors) console.warn(`[spike] Skipping file: ${e}`)
  const wanted = files.filter((f) => codes.includes(f.code))
  if (wanted.length === 0) {
    console.error(`[spike] No subject files for codes ${codes.join(', ')} under ${dir}.`)
    process.exit(1)
  }

  const perPaper: Record<string, unknown>[] = []
  const occurrences: { stem: string; year: number; paperKey: string }[] = []
  let papersChecked = 0
  let msRowsChecked = 0
  let msKeyLines = 0
  const msExamples: string[] = []
  let totalCandidates = 0
  let totalMarks = 0
  let withMarks = 0
  let withCommandWord = 0
  let withParts = 0
  let lowConfidence = 0
  let lossyStems = 0
  const allFailures: { paper: string; kind: string; number: number; example: string }[] = []

  for (const file of wanted) {
    for (const row of file.papers) {
      const year = Number(row.year)
      if (!Number.isFinite(year) || year < years[0] || year > years[1]) continue
      if (row.type !== 'qp') continue
      const session = String(row.session) as PastPaperSession
      const type = 'qp' as PastPaperType
      const { paperNumber, variant } = parsePaperVariant(file.code, String(row.filename ?? ''), row.paper, row.variant)
      const key = paperKeyFor(file.code, year, session, type, paperNumber, variant)
      const text = typeof row.text === 'string' ? row.text : ''
      if (!text.trim()) continue
      papersChecked++
      const { drafts, body } = extractCandidatesFromText(text)
      const summary = summarizeExtraction(drafts)
      totalCandidates += summary.candidates
      totalMarks += summary.totalMarks
      withMarks += summary.withMarks
      withCommandWord += summary.withCommandWord
      withParts += summary.withParts
      lowConfidence += summary.lowConfidence
      for (const d of drafts) {
        const stem = d.stem || d.parts.map((p) => `(${p.label}) ${p.text}`).join(' ')
        if (PRIVATE_USE.test(stem)) lossyStems++
        occurrences.push({ stem, year, paperKey: key })
      }
      for (const f of extractionFailures(drafts, 2)) {
        allFailures.push({ paper: String(row.filename), kind: f.kind, number: f.number, example: f.example })
      }
      perPaper.push({
        filename: row.filename,
        year,
        session,
        paper: paperNumber,
        variant,
        chars: text.length,
        linesDropped: body.linesDropped,
        preambleChars: body.preambleChars,
        ...summary,
      })
    }
    // Mark-scheme probe: the paired MS is tabular method-mark prose,
    // not "1. <answer>" lines. Count lines after the table header
    // that start with a question key, and keep verbatim examples
    // so the gap is evidence, not an assertion.
    for (const row of file.papers) {
      const year = Number(row.year)
      if (!Number.isFinite(year) || year < years[0] || year > years[1]) continue
      if (row.type !== 'ms') continue
      const text = typeof row.text === 'string' ? row.text : ''
      const tableAt = text.indexOf('Question Answer Marks Guidance')
      if (tableAt === -1) continue
      msRowsChecked++
      const lines = text.slice(tableAt).split('\n').map((l) => l.trim()).filter(Boolean)
      for (const line of lines) {
        if (/^\d{1,2}(\([a-z]\))?\s+\S/.test(line)) {
          msKeyLines++
          if (msExamples.length < 3) msExamples.push(line.slice(0, 140))
        }
      }
    }
  }

  const frequency = analyzeStemFrequency(occurrences, { minYears })
  const signalStems = frequency.stems.filter((s) => s.signalImportant)
  const familiesByYears: Record<string, number> = {}
  for (const stem of frequency.stems) {
    familiesByYears[String(stem.yearsSeen)] = (familiesByYears[String(stem.yearsSeen)] ?? 0) + 1
  }
  const report = {
    scope: { codes, years, minYears, sourceDir: dir },
    papersChecked,
    totalCandidates,
    totalMarks,
    withMarks,
    withCommandWord,
    withParts,
    lowConfidence,
    lossyStems,
    skippedShortStems: frequency.skippedShort,
    totalOccurrences: frequency.totalOccurrences,
    distinctStemFamilies: frequency.stems.length,
    signalImportantFamilies: signalStems.length,
    familiesByYears,
    msRowsChecked,
    msKeyLines,
    msExamples,
    failures: allFailures.slice(0, 12),
    topFamilies: frequency.stems.slice(0, 15),
    perPaper,
  }
  writeFileSync(out, JSON.stringify(report, null, 2))
  console.log(`[spike] Codes ${codes.join(', ')}, years ${years[0]}–${years[1]}, threshold ${minYears}+ distinct years.`)
  console.log(`[spike] QP papers parsed: ${papersChecked}; candidates: ${totalCandidates}; total marks: ${totalMarks}.`)
  console.log(`[spike] With marks: ${withMarks}; with command word: ${withCommandWord}; with parts: ${withParts}; low confidence (<50%): ${lowConfidence}.`)
  console.log(`[spike] Lossy stems (private-use/replacement glyphs): ${lossyStems}; short stems skipped by frequency analysis: ${frequency.skippedShort}.`)
  console.log(`[spike] Distinct stem families: ${frequency.stems.length}; signal-important (>=${minYears} years): ${signalStems.length}.`)
  console.log(`[spike] Mark schemes checked: ${msRowsChecked}; question-key lines: ${msKeyLines} (tabular method-mark prose — no clean final answers; see report).`)
  console.log(`[spike] Report written to ${out} (outside the repo; partner text is never committed).`)
  console.log('[spike] NOTHING was saved to any database and nothing was published. Candidates need human review at /admin/ocr.')
}

main()
