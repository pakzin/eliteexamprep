/**
 * Extraction of question candidates from partner past-paper
 * `extractedText` — pure and unit-tested.
 *
 * This adapts the existing OCR parser (src/lib/ocr-parser.ts) to
 * the shape of real CAIE extracted text WITHOUT changing the
 * parser's behaviour on pasted / OCR text: `extractPaperBody`
 * strips only page furniture that can never be question content,
 * then the unchanged `splitOcrIntoQuestions` does the splitting.
 *
 * Real-text furniture observed in 9709 QP dumps (Oct/Nov 2025,
 * Paper 1, and siblings):
 * - `(cid:44)(cid:1)...` lines: font-encoding artefacts from the
 *   PDF text layer, carrying no readable content.
 * - `* 0000800000001 *` / `*4216415623*`: barcode / page-id lines.
 * - Long runs of `.` characters: the dotted answer space.
 * - Bare page numbers and `DC (DE/SW) ...` / copyright lines in
 *   the cover + page-header clusters, before the first question.
 * - A long instructions block before question 1 (total mark,
 *   calculator rules, accuracy rules). It is NOT part of any
 *   question: the body starts at the first `1.` question line.
 *
 * Honest limits (spike-measured, see ITERATION_LOG.md):
 * - Mark schemes are tabular method-mark prose ("Question /
 *   Answer / Marks / Guidance" with M1/A1/B1 steps), not
 *   `1. <answer>` lines, so the existing mark-scheme reader
 *   cannot yield usable correct answers from them. Candidates
 *   therefore always need a human to supply topic + answer from
 *   the mark scheme — extraction never invents answers and
 *   nothing here auto-publishes.
 * - Maths notation in the dumps is lossy (superscripts flattened
 *   to plain digits, symbols replaced by private-use glyphs), so
 *   stems need human cleanup before they are usable questions.
 *   Confidence scores from the parser reflect this.
 */

import { splitOcrIntoQuestions, type OcrQuestionDraft } from './ocr-parser'

export interface PaperBodyResult {
  /** Body text: furniture stripped, starting at question 1. */
  body: string
  /** How many lines were dropped as furniture. */
  linesDropped: number
  /** Characters of cover/instructions text before question 1. */
  preambleChars: number
  /** Whether a numbered question 1 was found at all. */
  foundQuestionOne: boolean
}

const CID_ONLY = /^(\(cid:\d+\)\s*)+$/
const CID_TOKEN = /\(cid:\d+\)/g
const BARCODE_LINE = /^\*[\d\s*]+\*$/
const DOT_RUN = /^\.{8,}$/
const HEADER_CLUSTER = /^(©.*|DC\s*\(.*|cambridge international.*|mathematics\s+9709.*|paper\s+\d+.*|mark scheme|maximum mark.*)$/i
/** First line of the end-of-paper matter: nothing after it is a question. */
const END_OF_PAPER = /^(end of (the )?question paper|blank page|additional page)\b/i
/**
 * Upside-down margin text ("DO NOT WRITE IN THIS MARGIN") arrives
 * as one word per line, repeated down every page, plus the "DFD"
 * page code. None of it is question content.
 */
const MARGIN_WORDS = new Set(['NIGRAM', 'SIHT', 'NI', 'ETIRW', 'TON', 'OD', 'DFD'])
const MARGIN_LINE = /^(\s*©|\[turn over|turn over)/i

/**
 * Strip page furniture from raw extracted text and cut the cover /
 * instructions preamble, returning the question body. When no
 * numbered question 1 is found, the furniture-stripped text is
 * returned whole (so short pasted texts keep the parser's
 * single-draft fallback behaviour).
 */
export function extractPaperBody(text: string): PaperBodyResult {
  const rawLines = text.replace(/\r\n?/g, '\n').split('\n')
  // Pass 1: mark furniture lines (cid artefacts, barcodes, dot
  // runs). Bare page numbers travel in the same header clusters
  // ("* ... *", "2", "(cid:...)"), so a bare-digit line adjacent
  // to a furniture line is a page number, not a question.
  const isFurniture: boolean[] = rawLines.map((raw) => {
    const line = raw.replace(CID_TOKEN, '').replace(/[ \t]+/g, ' ').trim()
    return (
      !line ||
      CID_ONLY.test(raw.trim()) ||
      BARCODE_LINE.test(line) ||
      DOT_RUN.test(line) ||
      MARGIN_WORDS.has(line) ||
      MARGIN_LINE.test(line)
    )
  })
  let linesDropped = 0
  const cleaned: string[] = []
  for (let i = 0; i < rawLines.length; i++) {
    if (isFurniture[i]) {
      linesDropped++
      continue
    }
    const line = rawLines[i].replace(CID_TOKEN, '').replace(/[ \t]+/g, ' ').trim()
    if (/^\d{1,2}$/.test(line) && (isFurniture[i - 1] || isFurniture[i + 1])) {
      linesDropped++
      continue
    }
    cleaned.push(line)
  }
  // (The end-of-paper cut happens below, once question 1 has
  // been found, so a stray marker in the cover can never empty
  // the body.)
  // Find the first question-1 line. Real CAIE dumps use a bare
  // number ("1 Find ...") as often as "1. Find ...", so both
  // count — but the cover also contains "1 hour 50 minutes".
  // A bare "1" line only counts when it starts with a command
  // word or is long enough to be a stem; the duration line is
  // neither.
  let firstQuestion = -1
  for (let i = 0; i < cleaned.length; i++) {
    const line = cleaned[i]
    const punctuated = /^(?:Q(?:uestion)?\s*)?1[.)]\s+\S/.test(line)
    if (punctuated) {
      firstQuestion = i
      break
    }
    const bare = line.match(/^1\s+(\S.*)$/)
    if (bare && (/^(find|calculate|show|prove|sketch|explain|hence|solve|given|use|state|write|the|a|an)\b/i.test(bare[1]) || bare[1].length >= 25)) {
      firstQuestion = i
      break
    }
  }
  if (firstQuestion === -1) {
    return { body: cleaned.join('\n').trim(), linesDropped, preambleChars: 0, foundQuestionOne: false }
  }
  // Cut the end-of-paper matter: the lined "Additional Page",
  // "BLANK PAGE" notice and "END OF QUESTION PAPER" come after
  // the last question, but their numbered notices would otherwise
  // parse as extra candidates.
  const endAt = cleaned.findIndex((l, i) => i > firstQuestion && END_OF_PAPER.test(l))
  if (endAt !== -1) {
    linesDropped += cleaned.length - endAt
    cleaned.length = endAt
  }
  const preamble = cleaned.slice(0, firstQuestion)
  const preambleChars = preamble.join('\n').length
  // Drop bare page numbers + header-cluster lines from the preamble
  // only; after question 1 starts, bare numbers are kept (they may
  // be legitimate bare question numbers).
  linesDropped += preamble.filter((l) => /^\d{1,2}$/.test(l) || HEADER_CLUSTER.test(l)).length
  const body = cleaned.slice(firstQuestion).join('\n').trim()
  return { body, linesDropped, preambleChars, foundQuestionOne: true }
}

/** Parse candidates from raw extracted text: furniture strip + existing parser. */
export function extractCandidatesFromText(text: string): { drafts: OcrQuestionDraft[]; body: PaperBodyResult } {
  const body = extractPaperBody(text)
  return { drafts: splitOcrIntoQuestions(body.body), body }
}

export interface ExtractionSummary {
  /** Candidate question drafts parsed. */
  candidates: number
  /** Candidates with at least one [n] mark marker found. */
  withMarks: number
  /** Candidates with a command word detected. */
  withCommandWord: number
  /** Candidates split into (a)/(b) parts. */
  withParts: number
  /** Candidates with a usable stem (>= 30 chars). */
  withUsableStem: number
  /** Mean parser confidence (0–100). */
  meanConfidence: number
  /** Candidates below 50% confidence (need a careful check). */
  lowConfidence: number
  /** Total marks summed across candidates (part marks included via draft totals). */
  totalMarks: number
}

/** Aggregate quality numbers for one paper's drafts. */
export function summarizeExtraction(drafts: OcrQuestionDraft[]): ExtractionSummary {
  if (drafts.length === 0) {
    return {
      candidates: 0,
      withMarks: 0,
      withCommandWord: 0,
      withParts: 0,
      withUsableStem: 0,
      meanConfidence: 0,
      lowConfidence: 0,
      totalMarks: 0,
    }
  }
  const withMarks = drafts.filter((d) => !d.confidenceReasons.some((r) => r.startsWith('No marks found'))).length
  return {
    candidates: drafts.length,
    withMarks,
    withCommandWord: drafts.filter((d) => d.commandWord).length,
    withParts: drafts.filter((d) => d.parts.length > 0).length,
    withUsableStem: drafts.filter((d) => d.stem.length >= 30 || d.parts.length > 0).length,
    meanConfidence: Math.round(drafts.reduce((s, d) => s + d.confidence, 0) / drafts.length),
    lowConfidence: drafts.filter((d) => d.confidence < 50).length,
    totalMarks: drafts.reduce((s, d) => s + d.marks, 0),
  }
}

/** Failure examples for honest reporting: short stems / no marks / low confidence. */
export function extractionFailures(drafts: OcrQuestionDraft[], limit = 3): { kind: string; number: number; example: string }[] {
  const failures: { kind: string; number: number; example: string }[] = []
  for (const d of drafts) {
    if (failures.length >= limit) break
    const stem = d.stem || d.parts.map((p) => `(${p.label}) ${p.text}`).join(' ')
    if (stem.length < 30 && d.parts.length === 0) {
      failures.push({ kind: 'short-stem', number: d.number, example: stem.slice(0, 120) || '(empty stem)' })
    } else if (d.confidenceReasons.some((r) => r.startsWith('No marks found'))) {
      failures.push({ kind: 'no-marks', number: d.number, example: stem.slice(0, 120) })
    } else if (d.confidence < 50) {
      failures.push({ kind: 'low-confidence', number: d.number, example: `${d.confidence}%: ${d.confidenceReasons.join(' ')} — ${stem.slice(0, 80)}` })
    }
  }
  return failures
}
