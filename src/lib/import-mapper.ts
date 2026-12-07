/**
 * Import mapper: turns the GitHub source repo's data files into Payload
 * payloads. Pure and unit-tested — it never talks to Payload or the
 * network, so the seed script can fetch from GitHub (or read local files)
 * and this mapper decides what each record becomes.
 *
 * Expected source shapes (all arrays, extra fields ignored):
 *   qualifications: [{ slug, name }]
 *   boards:         [{ slug, name, qualificationSlug }]
 *   subjects:       [{ slug, name, qualificationSlug, boardSlug? }]
 *   topics:         [{ slug, name, subjectSlug, syllabusWeight }]
 *   papers:         [{ slug, boardSlug, subjectSlug, session, year, paperNumber, officialUrl? }]
 *   questions:      [{ slug, topicSlug, text, answerType, correctAnswer,
 *                      tolerance?, options?, hints?, workedSolution?,
 *                      marks?, difficulty?, images?, isActive?, paperSlug? }]
 * A record whose references cannot be resolved is *skipped* with a
 * reason — never created with a dangling relationship.
 */

export const normalizeSlug = (value: string): string =>
  value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

export interface LookupMaps {
  qualifications: Map<string, string>
  boards: Map<string, string>
  subjects: Map<string, string>
  topics: Map<string, string>
  papers: Map<string, string>
}

export interface Skipped {
  slug: string
  kind: string
  reason: string
}

export type CommandWord = 'calculate' | 'show that' | 'find' | 'prove' | 'sketch' | 'explain' | 'hence'

export interface MappedQuestionPart {
  label: string
  text?: string
  answerType: 'numeric' | 'mcq' | 'algebraic'
  correctAnswer: string
  tolerance?: number | null
  options?: { optionId: string; label: string }[]
  hints?: { hint: string }[]
  workedSolution?: string
  marks: number
}

export interface MappedQuestion {
  slug: string
  topic: string
  text: string
  answerType: 'numeric' | 'mcq' | 'algebraic'
  correctAnswer: string
  tolerance: number | null
  options: { optionId: string; label: string }[]
  hints: { hint: string }[]
  workedSolution: string | null
  marks: number
  difficulty: 'easy' | 'medium' | 'hard'
  images: string[]
  isActive: boolean
  paper: string | null
  commandWord?: CommandWord
  skills?: string[]
  estimatedMinutes?: number | null
  parts?: MappedQuestionPart[]
}

const ANSWER_TYPES = new Set(['numeric', 'mcq', 'algebraic'])
const DIFFICULTIES = new Set(['easy', 'medium', 'hard'])
const COMMAND_WORDS = new Set(['calculate', 'show that', 'find', 'prove', 'sketch', 'explain', 'hence'])

function mapParts(raw: unknown): MappedQuestionPart[] | undefined {
  if (!Array.isArray(raw) || raw.length < 2) return undefined
  const parts: MappedQuestionPart[] = []
  for (const [i, item] of raw.entries()) {
    const p = item as Record<string, unknown>
    const answerType = String(p.answerType ?? '')
    if (!ANSWER_TYPES.has(answerType)) return undefined
    const correctAnswer = p.correctAnswer
    if (correctAnswer === undefined || correctAnswer === null || String(correctAnswer).trim() === '') return undefined
    parts.push({
      label: String(p.label ?? String.fromCharCode(97 + i)),
      text: p.text ? String(p.text) : undefined,
      answerType: answerType as MappedQuestionPart['answerType'],
      correctAnswer: String(correctAnswer),
      tolerance: p.tolerance === undefined || p.tolerance === null ? null : Number(p.tolerance),
      options: Array.isArray(p.options)
        ? p.options.map((o: unknown, j: number) => {
            if (typeof o === 'string') return { optionId: String.fromCharCode(97 + j), label: o }
            const obj = o as Record<string, unknown>
            return { optionId: String(obj.optionId ?? obj.id ?? String.fromCharCode(97 + j)), label: String(obj.label ?? obj.text ?? '') }
          })
        : undefined,
      hints: Array.isArray(p.hints)
        ? p.hints.map((h: unknown) => ({ hint: typeof h === 'string' ? h : String((h as Record<string, unknown>).hint ?? '') })).filter((h) => h.hint.trim())
        : undefined,
      workedSolution: p.workedSolution ? String(p.workedSolution) : undefined,
      marks: Number(p.marks ?? 1) || 1,
    })
  }
  return parts
}

export function mapQuestion(
  raw: Record<string, unknown>,
  lookups: LookupMaps,
): { question: MappedQuestion | null; skipped?: Skipped } {
  const slug = normalizeSlug(String(raw.slug ?? ''))
  if (!slug) return { question: null, skipped: { slug: '(missing)', kind: 'question', reason: 'Missing slug.' } }
  const topicId = lookups.topics.get(normalizeSlug(String(raw.topicSlug ?? '')))
  if (!topicId) {
    return { question: null, skipped: { slug, kind: 'question', reason: `Unknown topicSlug "${raw.topicSlug}".` } }
  }
  const answerType = String(raw.answerType ?? '')
  if (!ANSWER_TYPES.has(answerType)) {
    return { question: null, skipped: { slug, kind: 'question', reason: `Unknown answerType "${answerType}".` } }
  }
  const text = String(raw.text ?? '').trim()
  if (!text) {
    return { question: null, skipped: { slug, kind: 'question', reason: 'Missing question text.' } }
  }
  const correctAnswer = raw.correctAnswer
  if (correctAnswer === undefined || correctAnswer === null || String(correctAnswer).trim() === '') {
    return { question: null, skipped: { slug, kind: 'question', reason: 'Missing correctAnswer.' } }
  }
  const difficulty = String(raw.difficulty ?? 'medium')
  const rawOptions = Array.isArray(raw.options) ? raw.options : []
  const options = rawOptions.map((o, i) => {
    if (typeof o === 'string') return { optionId: String.fromCharCode(97 + i), label: o }
    const obj = o as Record<string, unknown>
    // Source files use `id` for the option key; the Payload field is
    // `optionId` because a subfield named `id` collides with the array
    // row's own id (unique across the whole table — a second MCQ with
    // options a/b/c/d would fail to seed). Accept both spellings.
    return { optionId: String(obj.optionId ?? obj.id ?? String.fromCharCode(97 + i)), label: String(obj.label ?? obj.text ?? '') }
  })
  if (answerType === 'mcq' && options.length < 2) {
    return { question: null, skipped: { slug, kind: 'question', reason: 'MCQ questions need at least 2 options.' } }
  }
  const hints = (Array.isArray(raw.hints) ? raw.hints : []).map((h) => ({
    hint: typeof h === 'string' ? h : String((h as Record<string, unknown>).hint ?? ''),
  })).filter((h) => h.hint.trim().length > 0)
  const paperSlug = raw.paperSlug ? normalizeSlug(String(raw.paperSlug)) : ''
  const commandWord = String(raw.commandWord ?? '')
  const skills = Array.isArray(raw.skills) ? raw.skills.map(String).map((s) => s.trim()).filter(Boolean) : undefined
  const estimatedMinutes =
    raw.estimatedMinutes === undefined || raw.estimatedMinutes === null || raw.estimatedMinutes === ''
      ? null
      : Number(raw.estimatedMinutes)
  const parts = mapParts(raw.parts)
  return {
    question: {
      slug,
      topic: topicId,
      text,
      answerType: answerType as MappedQuestion['answerType'],
      correctAnswer: String(correctAnswer),
      tolerance: raw.tolerance === undefined || raw.tolerance === null ? null : Number(raw.tolerance),
      options,
      hints,
      workedSolution: raw.workedSolution ? String(raw.workedSolution) : null,
      marks: Number(raw.marks ?? 1) || 1,
      difficulty: (DIFFICULTIES.has(difficulty) ? difficulty : 'medium') as MappedQuestion['difficulty'],
      images: (Array.isArray(raw.images) ? raw.images : []).map(String),
      isActive: raw.isActive !== false,
      paper: paperSlug ? (lookups.papers.get(paperSlug) ?? null) : null,
      ...(COMMAND_WORDS.has(commandWord) ? { commandWord: commandWord as CommandWord } : {}),
      ...(skills && skills.length > 0 ? { skills } : {}),
      ...(estimatedMinutes && Number.isFinite(estimatedMinutes) ? { estimatedMinutes } : {}),
      ...(parts ? { parts } : {}),
    },
  }
}

export function mapTopic(
  raw: Record<string, unknown>,
  lookups: LookupMaps,
): { topic: { slug: string; name: string; subject: string; syllabusWeight: number } | null; skipped?: Skipped } {
  const slug = normalizeSlug(String(raw.slug ?? ''))
  const subjectId = lookups.subjects.get(normalizeSlug(String(raw.subjectSlug ?? '')))
  if (!slug || !subjectId) {
    return { topic: null, skipped: { slug: slug || '(missing)', kind: 'topic', reason: `Unknown subjectSlug "${raw.subjectSlug}".` } }
  }
  return {
    topic: {
      slug,
      name: String(raw.name ?? slug),
      subject: subjectId,
      syllabusWeight: Number(raw.syllabusWeight ?? 0) || 0,
    },
  }
}

export function mapPaper(
  raw: Record<string, unknown>,
  lookups: LookupMaps,
): { paper: { slug: string; board: string; subject: string; session: string; year: number; paperNumber: number; officialUrl: string | null } | null; skipped?: Skipped } {
  const slug = normalizeSlug(String(raw.slug ?? ''))
  const boardId = lookups.boards.get(normalizeSlug(String(raw.boardSlug ?? '')))
  const subjectId = lookups.subjects.get(normalizeSlug(String(raw.subjectSlug ?? '')))
  if (!slug || !boardId || !subjectId) {
    return { paper: null, skipped: { slug: slug || '(missing)', kind: 'paper', reason: 'Unknown boardSlug or subjectSlug.' } }
  }
  return {
    paper: {
      slug,
      board: boardId,
      subject: subjectId,
      session: String(raw.session ?? ''),
      year: Number(raw.year ?? 0),
      paperNumber: Number(raw.paperNumber ?? 1),
      officialUrl: raw.officialUrl ? String(raw.officialUrl) : null,
    },
  }
}
