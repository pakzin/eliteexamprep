/**
 * OCR paper parsing — pure and unit-tested.
 *
 * Turns the raw text of an exam / past-paper page (from the PDF text
 * layer, or from Tesseract OCR of a scan) into per-question drafts in
 * the same JSON shape the question importer and the seed files use
 * (see src/lib/import-mapper.ts). Nothing here talks to Payload, the
 * network, or the browser: the client OCR engine
 * (src/lib/ocr-engine.ts) produces text, this module decides what
 * each question is.
 *
 * Honest limits, by design:
 * - OCR cannot know the topic, the intended answer, or the mark
 *   scheme. Every draft carries a confidence score and a list of
 *   reasons, and rows without a topic or a correct answer cannot be
 *   saved to the schema until a super admin fills them in.
 * - Marks, parts and command words are *suggestions* read off the
 *   page. The review screen always shows the raw extracted text
 *   beside each draft so a human can check it.
 */

import { normalizeSlug } from './import-mapper'

export type OcrCommandWord = 'calculate' | 'show that' | 'find' | 'prove' | 'sketch' | 'explain' | 'hence'

export interface OcrPartDraft {
  label: string
  text: string
  marks: number
  suggestedAnswer?: string
}

export interface OcrQuestionDraft {
  number: number
  stem: string
  parts: OcrPartDraft[]
  /** Marks for the whole question: the sum of part marks, else the [n] marker, else 1. */
  marks: number
  commandWord?: OcrCommandWord
  /** MCQ options found on the page, in order. Empty for non-MCQ questions. */
  options: { optionId: string; label: string }[]
  confidence: number
  confidenceReasons: string[]
  /** The cleaned text this draft was parsed from (shown in review). */
  rawText: string
  suggestedAnswer?: string
}

export interface OcrQuestionJson {
  slug: string
  topicSlug: string
  text: string
  answerType: 'numeric' | 'mcq' | 'algebraic'
  correctAnswer: string
  tolerance?: number
  options?: { optionId: string; label: string }[]
  hints?: { hint: string }[]
  workedSolution?: string
  marks: number
  difficulty: 'easy' | 'medium' | 'hard'
  commandWord?: OcrCommandWord
  skills?: string[]
  estimatedMinutes?: number
  parts?: {
    label: string
    text?: string
    answerType: 'numeric' | 'mcq' | 'algebraic'
    correctAnswer: string
    marks: number
  }[]
  paperSlug?: string
}

const COMMAND_WORDS: OcrCommandWord[] = ['calculate', 'show that', 'find', 'prove', 'sketch', 'explain', 'hence']

/** Page furniture that is never part of a question. */
const FURNITURE =
  /^(page\s+\d+|turn over|continued|end of (the )?(question )?paper|blank page|total\s*[:.]?\s*\d+|©.*|copyright.*|candidate name.*|centre number.*)$/i

/**
 * Clean raw OCR / PDF text: normalise line endings and punctuation,
 * repair ligatures and hyphenated line breaks, drop page furniture
 * and repeated running headers, collapse blank runs.
 */
export function cleanOcrText(text: string): string {
  const lines = text
    .replace(/\r\n?/g, '\n')
    .replace(/ﬁ/g, 'fi')
    .replace(/ﬂ/g, 'fl')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/�/g, '')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
  // Join hyphenated words split across lines: "differ-\nentiate" -> "differentiate".
  const joined: string[] = []
  for (const line of lines) {
    const prev = joined[joined.length - 1]
    if (prev !== undefined && /[a-z]-$/.test(prev) && /^[a-z]/.test(line)) {
      joined[joined.length - 1] = prev.slice(0, -1) + line
    } else {
      joined.push(line)
    }
  }
  const kept: string[] = []
  let blanks = 0
  for (const line of joined) {
    if (line === '') {
      blanks++
      if (blanks <= 1) kept.push(line)
      continue
    }
    blanks = 0
    if (FURNITURE.test(line)) continue
    kept.push(line)
  }
  return kept.join('\n').trim()
}

const QUESTION_START = /^(?:Q(?:uestion)?\s*)?(\d{1,2})[.)]\s+(.*)$/i
const QUESTION_START_BARE = /^(?:Q(?:uestion)?\s*)?(\d{1,2})\s*[:.]?$/
/**
 * Real CAIE extracted text uses a bare number for question starts
 * ("1 Find ...", "2 (a) ..."). A bare-number line is only a
 * question start when it is the NEXT number in sequence and its
 * rest starts with a capital or a part label — so a continuation
 * line like "3 significant figures" mid-question never splits.
 * See src/lib/past-paper-extraction.ts for the paper-level use.
 */
const QUESTION_START_BARE_NUMBER = /^(\d{1,2})\s+(\S.*)$/
const PART_START = /^\(([a-z])\)\s*(.*)$/
const PART_START_PLAIN = /^([a-z])[.)]\s+(\S.*)$/
const MCQ_OPTION = /^[A-D][.)]\s+(.+)$/
const MARK_BRACKET = /\[(\d+)\s*(?:marks?)?\]/gi
const MARK_PARENS = /\((\d+)\s*marks?\)/gi
const TOTAL_MARK = /\[Total\s*:?\s*(\d+)\]/i

/** Pull every [n] / (n marks) marker out of a line, returning the text without them. */
function stripMarks(line: string): { text: string; marks: number[] } {
  const marks: number[] = []
  let text = line
    .replace(MARK_BRACKET, (_m, n: string) => {
      marks.push(Number(n))
      return ''
    })
    .replace(MARK_PARENS, (_m, n: string) => {
      marks.push(Number(n))
      return ''
    })
  text = text.replace(TOTAL_MARK, '').trim()
  return { text: text.replace(/\s+/g, ' ').trim(), marks }
}

export function detectCommandWord(stem: string): OcrCommandWord | undefined {
  const head = stem.slice(0, 80).toLowerCase()
  let earliest: { word: OcrCommandWord; at: number } | null = null
  for (const word of COMMAND_WORDS) {
    const at = head.search(new RegExp(`\\b${word.replace(' ', '\\s+')}\\b`))
    if (at !== -1 && (earliest === null || at < earliest.at)) earliest = { word, at }
  }
  return earliest?.word
}

function confidenceFor(draft: Omit<OcrQuestionDraft, 'confidence' | 'confidenceReasons'>, marksFound: boolean): {
  confidence: number
  confidenceReasons: string[]
} {
  let score = 98
  const reasons: string[] = []
  if (!marksFound) {
    score -= 20
    reasons.push('No marks found on the page for this question.')
  }
  if (draft.stem.length < 30) {
    score -= 15
    reasons.push('Question text is very short — check the scan was read fully.')
  }
  const chars = draft.rawText.replace(/\s/g, '')
  const weird = chars.length > 0 ? [...chars].filter((c) => !/[A-Za-z0-9$£%.,;:!?()\-+*/=^_'"]/.test(c)).length / chars.length : 0
  if (weird > 0.25) {
    score -= 20
    reasons.push('A lot of unusual characters — the scan may need a clearer image.')
  }
  if (!/[.?!]$/.test(draft.stem.trim()) && draft.parts.length === 0) {
    score -= 5
    reasons.push('No sentence ending found — the question may be cut off.')
  }
  return { confidence: Math.max(20, Math.min(98, score)), confidenceReasons: reasons }
}

interface BlockLine {
  text: string
  marks: number[]
}

function parseBlock(number: number, rawLines: string[]): OcrQuestionDraft {
  const lines: BlockLine[] = rawLines.map((line) => {
    const { text, marks } = stripMarks(line)
    return { text, marks }
  })
  const totalMatch = rawLines.join(' ').match(TOTAL_MARK)
  const totalMarks = totalMatch ? Number(totalMatch[1]) : null

  // MCQ options: three or more consecutive A./B./C. lines.
  const options: { optionId: string; label: string }[] = []
  let optionStart = -1
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].text.match(MCQ_OPTION)
    if (m && (options.length === 0 ? /^[A-C]$/.test(m[0][0]) : m[0][0] === String.fromCharCode(65 + options.length))) {
      if (options.length === 0) optionStart = i
      options.push({ optionId: m[0][0].toLowerCase(), label: m[1].trim() })
    } else if (options.length > 0) {
      break
    }
  }
  const hasMcqOptions = options.length >= 3
  const stemLines = hasMcqOptions ? lines.slice(0, optionStart) : lines
  const optionLines = hasMcqOptions ? lines.slice(optionStart, optionStart + options.length) : []
  void optionLines

  // Parts: (a) (b) ... — only when the first part label is (a).
  const partStarts: number[] = []
  stemLines.forEach((line, i) => {
    const m = line.text.match(PART_START) ?? line.text.match(PART_START_PLAIN)
    if (m && m[1] === 'a') partStarts.push(i)
    else if (m && partStarts.length > 0 && m[1] === String.fromCharCode(97 + partStarts.length)) partStarts.push(i)
  })
  const hasParts = partStarts.length >= 1

  let stem = ''
  const parts: OcrPartDraft[] = []
  let blockMarks = 0
  if (hasParts) {
    const stemEnd = partStarts[0]
    stem = stemLines
      .slice(0, stemEnd)
      .map((l) => l.text)
      .join(' ')
      .trim()
    blockMarks += stemLines.slice(0, stemEnd).reduce((sum, l) => sum + l.marks.reduce((a, b) => a + b, 0), 0)
    partStarts.forEach((start, idx) => {
      const end = partStarts[idx + 1] ?? stemLines.length
      const chunk = stemLines.slice(start, end)
      const first = chunk[0].text.match(PART_START) ?? chunk[0].text.match(PART_START_PLAIN)
      const firstText = first ? first[2] : chunk[0].text
      const text = [firstText, ...chunk.slice(1).map((l) => l.text)].join(' ').trim()
      const marks = chunk.reduce((sum, l) => sum + l.marks.reduce((a, b) => a + b, 0), 0)
      blockMarks += marks
      parts.push({ label: String.fromCharCode(97 + idx), text, marks: marks || 1 })
    })
  } else {
    stem = stemLines.map((l) => l.text).join(' ').trim()
    blockMarks = stemLines.reduce((sum, l) => sum + l.marks.reduce((a, b) => a + b, 0), 0)
  }
  if (hasMcqOptions) {
    // Real papers put the [n] mark AFTER the last option, on its
    // own line — those trailing lines are outside stemLines, so
    // their marks were previously lost and the draft reported
    // "no marks found". Count them (the [Total: n] form is handled
    // separately above and is already stripped from line text).
    const tail = lines.slice(optionStart + options.length)
    blockMarks += tail.reduce((sum, l) => sum + l.marks.reduce((a, b) => a + b, 0), 0)
  }
  const marks = totalMarks ?? (blockMarks > 0 ? blockMarks : 1)
  const rawText = rawLines.join('\n')
  const base: Omit<OcrQuestionDraft, 'confidence' | 'confidenceReasons'> = {
    number,
    stem,
    parts,
    marks,
    commandWord: detectCommandWord(stem),
    options: hasMcqOptions ? options : [],
    rawText,
  }
  const { confidence, confidenceReasons } = confidenceFor(base, totalMarks !== null || blockMarks > 0)
  return { ...base, confidence, confidenceReasons }
}

/**
 * Split cleaned paper text into question drafts. Question boundaries
 * are lines starting `1.`, `1)`, `Q1.` or `Question 1`. Text with no
 * numbered questions becomes a single draft so the reviewer can still
 * work with it.
 */
export function splitOcrIntoQuestions(text: string): OcrQuestionDraft[] {
  const cleaned = cleanOcrText(text)
  if (!cleaned) return []
  const lines = cleaned.split('\n')
  const blocks: { number: number; lines: string[] }[] = []
  let current: { number: number; lines: string[] } | null = null
  let currentHasMarks = false
  const hasMarkMarker = (text: string): boolean =>
    /\[\d+\s*(?:marks?)?\]|\[\s*total\s*:?\s*\d+\]|\((\d+)\s*marks?\)/i.test(text)
  for (const line of lines) {
    const start = line.match(QUESTION_START)
    const bare = !start ? line.match(QUESTION_START_BARE) : null
    // Bare-number question start: a HIGHER number than the last
    // block (not necessarily the next one — diagram-only questions
    // sometimes have no text-layer number at all, so strict +1
    // sequencing would strand every later question), with a
    // capitalised stem or a part label after it, AND only once the
    // current block already has a marks marker — marks close a
    // question in real papers, so a bare number inside an unmarked
    // block is a continuation (diagram label, list item), not a
    // new question.
    const bareNumber = !start && !bare ? line.match(QUESTION_START_BARE_NUMBER) : null
    const higherNumber =
      blocks.length === 0 ? Number(bareNumber?.[1]) === 1 : Number(bareNumber?.[1]) > blocks[blocks.length - 1].number
    const bareNumberStart =
      bareNumber &&
      higherNumber &&
      (blocks.length === 0 || currentHasMarks) &&
      (/^[A-Z(]/.test(bareNumber[2]) || /^(find|calculate|show|prove|sketch|explain|hence)\b/i.test(bareNumber[2]))
        ? { number: Number(bareNumber[1]), rest: bareNumber[2] }
        : null
    if (bareNumberStart) {
      current = { number: bareNumberStart.number, lines: [bareNumberStart.rest] }
      blocks.push(current)
      currentHasMarks = hasMarkMarker(bareNumberStart.rest)
    } else if (start) {
      const number = Number(start[1])
      if (current && number === current.number) {
        // Same number again (a repeated running header) — keep it in the block.
        current.lines.push(line)
        currentHasMarks = currentHasMarks || hasMarkMarker(line)
        continue
      }
      current = { number, lines: start[2] ? [start[2]] : [] }
      blocks.push(current)
      currentHasMarks = hasMarkMarker(start[2] ?? '')
    } else if (bare) {
      const number = Number(bare[1])
      if (current && number === current.number) continue
      // A bare number is a question start only when it is the next
      // number in sequence. Anything else is a page number or an
      // equation fragment flattened onto its own line by the text
      // layer ("2", "8" from superscripts) — it stays in the
      // current block instead of opening a phantom question.
      const expectedBare = blocks.length === 0 ? 1 : blocks[blocks.length - 1].number + 1
      if (number !== expectedBare) {
        if (current) {
          current.lines.push(line)
          currentHasMarks = currentHasMarks || hasMarkMarker(line)
        } else {
          current = { number: 1, lines: [line] }
          blocks.push(current)
          currentHasMarks = hasMarkMarker(line)
        }
        continue
      }
      current = { number, lines: [] }
      blocks.push(current)
      currentHasMarks = false
    } else if (current) {
      current.lines.push(line)
      currentHasMarks = currentHasMarks || hasMarkMarker(line)
    } else {
      current = { number: 1, lines: [line] }
      blocks.push(current)
      currentHasMarks = hasMarkMarker(line)
    }
  }
  return blocks
    .filter((b) => b.lines.join(' ').trim().length > 0)
    .map((b) => parseBlock(b.number, b.lines))
}

/**
 * Read suggested answers out of mark-scheme text. Accepted shapes:
 *   1(a) x = 2        1. (b) 42        Q1a: 5        2  3.5
 * Keys are `1-a` / `1` (whole question). Trailing [n] marks are dropped.
 */
export function extractMarkSchemeAnswers(text: string): Map<string, string> {
  const answers = new Map<string, string>()
  const cleaned = cleanOcrText(text)
  for (const line of cleaned.split('\n')) {
    const m = line.match(/^(?:Q(?:uestion)?\s*)?(\d{1,2})\s*[.)]?\s*(?:\((\w{1,3})\)|([a-z]))?\s*[:.)-]?\s*(.+)$/i)
    if (!m) continue
    const value = m[4].replace(/\s*\[\d+\s*(?:marks?)?\]\s*$/i, '').trim()
    if (!value || value.length > 120) continue
    // Skip lines that look like question stems rather than answers.
    if (/^(find|calculate|show|prove|explain|sketch|hence|write|state|given)/i.test(value) && value.split(' ').length > 6) continue
    const part = (m[2] ?? m[3] ?? '').toLowerCase()
    answers.set(part ? `${m[1]}-${part}` : m[1], value)
  }
  return answers
}

/** Attach mark-scheme answers to drafts as suggestions (never as facts). */
export function applyMarkSchemeAnswers(
  drafts: OcrQuestionDraft[],
  answers: Map<string, string>,
): OcrQuestionDraft[] {
  return drafts.map((draft) => {
    const whole = answers.get(String(draft.number))
    const parts = draft.parts.map((part) => ({
      ...part,
      suggestedAnswer: answers.get(`${draft.number}-${part.label}`) ?? part.suggestedAnswer,
    }))
    return {
      ...draft,
      parts,
      suggestedAnswer: whole ?? draft.suggestedAnswer,
    }
  })
}

export function suggestDifficulty(marks: number): 'easy' | 'medium' | 'hard' {
  if (marks <= 2) return 'easy'
  if (marks >= 6) return 'hard'
  return 'medium'
}

/**
 * Convert one reviewed draft into the importer/seed JSON shape.
 * `correctAnswer` is empty when no mark-scheme answer was found —
 * the importer (and this UI) treat that row as incomplete, never
 * as a question with a blank answer.
 */
export function questionDraftToJson(
  draft: OcrQuestionDraft,
  opts: { slugPrefix: string; topicSlug: string; paperSlug?: string; answerType?: 'numeric' | 'mcq' | 'algebraic' },
): OcrQuestionJson {
  const answerType = opts.answerType ?? (draft.options.length >= 3 ? 'mcq' : 'numeric')
  // Multi-part questions still need a top-level correctAnswer in the
  // schema (see the seeded quadratic-parts question): fall back to
  // part (a)'s answer when no whole-question answer was found.
  const correctAnswer = draft.suggestedAnswer ?? draft.parts[0]?.suggestedAnswer ?? ''
  const json: OcrQuestionJson = {
    slug: normalizeSlug(`${opts.slugPrefix}-q${draft.number}`),
    topicSlug: opts.topicSlug,
    // Papers often put everything in the parts and leave no shared
    // stem ("1. (a) ... (b) ..."). The schema needs question text,
    // so fall back to the joined part texts rather than an empty stem.
    text: draft.stem || draft.parts.map((p) => `(${p.label}) ${p.text}`).join(' '),
    answerType,
    correctAnswer,
    marks: draft.marks,
    difficulty: suggestDifficulty(draft.marks),
    estimatedMinutes: Math.max(1, Math.round(draft.marks * 1.2)),
  }
  if (draft.commandWord) json.commandWord = draft.commandWord
  if (answerType === 'mcq' && draft.options.length >= 2) {
    json.options = draft.options
    if (draft.suggestedAnswer && !draft.options.some((o) => o.optionId === draft.suggestedAnswer)) {
      // A mark-scheme answer like "B" is the option id; anything else
      // stays as the suggested answer for the reviewer to fix.
      json.correctAnswer = draft.suggestedAnswer
    }
  }
  if (draft.parts.length > 0) {
    json.parts = draft.parts.map((part) => ({
      label: part.label,
      text: part.text,
      answerType: 'numeric' as const,
      correctAnswer: part.suggestedAnswer ?? '',
      marks: part.marks,
    }))
  }
  if (opts.paperSlug) json.paperSlug = opts.paperSlug
  return json
}

export function ocrQuestionsToJson(
  drafts: OcrQuestionDraft[],
  opts: { slugPrefix: string; topicSlug: string; paperSlug?: string },
): OcrQuestionJson[] {
  return drafts.map((d) => questionDraftToJson(d, opts))
}

/** What still blocks a JSON row from being saved to the schema. */
export function validateOcrJsonRow(row: OcrQuestionJson): string[] {
  const errors: string[] = []
  if (!row.topicSlug) errors.push('Choose a topic.')
  if (!row.text.trim()) errors.push('Question text is empty.')
  if (!row.correctAnswer.trim()) errors.push('Add the correct answer (from the mark scheme).')
  if (row.answerType === 'mcq' && (!row.options || row.options.length < 2)) {
    errors.push('MCQ questions need at least 2 options.')
  }
  if (row.parts) {
    row.parts.forEach((part) => {
      if (!part.correctAnswer.trim()) errors.push(`Part (${part.label}) needs its correct answer.`)
    })
  }
  return errors
}

/**
 * A `paper`-kind learning-content document (schema
 * `elite-exam-prep/learning-content` v1, see
 * src/lib/learning-content.ts), built from reviewed OCR rows. This is
 * the bridge from an OCR'd past paper to the interactive study
 * screens: import the downloaded JSON at
 * `/admin/import-learning-content` and it renders as a past paper in
 * `/app/study`, placed under its subject/lecture by the import
 * route's `resolvePlacement` (subject + exam names must match the
 * curriculum). Answers are deliberately not included — paper
 * documents carry no answer keys; marking lives in the `questions`
 * collection.
 */
export interface OcrPaperDocument {
  schema: 'elite-exam-prep/learning-content'
  schemaVersion: 1
  kind: 'paper'
  title: string
  exam: string
  subject: string
  topic?: string
  qualification?: string
  level?: string
  session?: string
  description?: string
  lecture?: string
  year: number
  instructions?: string
  questions: {
    label: string
    text: string
    marks: number
    pages?: number[]
    subparts?: { label: string; text: string; marks: number; pages?: number[] }[]
  }[]
}

export function ocrRowsToPaperDocument(
  rows: OcrQuestionJson[],
  meta: { title: string; exam: string; subject: string; topic?: string; year: number; instructions?: string },
): OcrPaperDocument {
  return {
    schema: 'elite-exam-prep/learning-content',
    schemaVersion: 1,
    kind: 'paper',
    title: meta.title,
    exam: meta.exam,
    subject: meta.subject,
    ...(meta.topic ? { topic: meta.topic } : {}),
    year: meta.year,
    ...(meta.instructions ? { instructions: meta.instructions } : {}),
    questions: rows.map((row, i) => ({
      label: String(i + 1),
      text: row.text,
      marks: row.marks,
      ...(row.parts && row.parts.length > 0
        ? {
            subparts: row.parts.map((part) => ({
              label: part.label,
              text: part.text ?? '',
              marks: part.marks,
            })),
          }
        : {}),
    })),
  }
}

/**
 * Clearly-labelled sample paper text for the "Try a sample" button:
 * three questions (single, multi-part, MCQ) in the shape real
 * A-Level papers use. This is demo *input*, not seeded data.
 */
export const SAMPLE_PAPER_TEXT = `Mathematics - Pure Mathematics
Paper 1
1. Find the exact value of x satisfying 3x - 7 = 11. [2]
2. (a) Differentiate f(x) = 3x^2 - 5x + 2 with respect to x. [2]
(b) Hence find the gradient of the curve y = f(x) at x = 2. [2]
[Total: 4]
3. Which of the following is equal to (x^2)^3?
A. x^5
B. x^6
C. x^8
D. 3x^2
[1]`
