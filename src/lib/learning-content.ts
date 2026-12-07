import { z } from 'zod'

/**
 * Study content (lectures, notes, quizzes, past papers), authored and
 * published by the super admin in the admin panel. This is the
 * versioned exchange format from the LMS frontend prototype
 * (`elite-exam-prep/learning-content`, schema version 1), adapted to
 * Zod v3. The validated document is the single source of truth stored
 * on the learningContents collection; the published snapshot is what
 * students ever see, and quiz answer keys are stripped from the
 * student projection before anything leaves the server.
 */

export const contentKinds = ['lecture', 'notes', 'quiz', 'paper'] as const
export type ContentKind = (typeof contentKinds)[number]

export const kindLabels: Record<ContentKind, string> = {
  lecture: 'Lecture',
  notes: 'Notes',
  quiz: 'Quiz',
  paper: 'Past paper',
}

const label = z.string().trim().min(1).max(160)
const contentText = z.string().trim().min(1).max(50_000)
const optionalLabel = z.string().trim().max(160).optional()
const httpsUrl = z
  .string()
  .trim()
  .max(2000)
  .url('Enter a video link that starts with https://.')
  .refine((v) => v.startsWith('https://'), 'Enter a video link that starts with https://.')
const pageLinks = z.array(z.number().int().positive()).max(200).optional()

const fields = {
  schema: z.literal('elite-exam-prep/learning-content'),
  schemaVersion: z.literal(1),
  title: label,
  exam: label,
  subject: label,
  topic: optionalLabel,
  qualification: optionalLabel,
  level: optionalLabel,
  session: optionalLabel,
  description: z.string().trim().max(500).optional(),
}

const quizQuestion = z
  .object({
    text: contentText,
    options: z.array(label).min(2).max(8),
    answerIndex: z.number().int().nonnegative(),
    explanation: z.string().trim().max(2000).optional(),
    pages: pageLinks,
  })
  .strict()
  .refine((question) => question.answerIndex < question.options.length, {
    path: ['answerIndex'],
    message: 'Choose the zero-based index of an available option.',
  })

export const learningContentSchema = z.discriminatedUnion('kind', [
  z
    .object({ ...fields, kind: z.literal('lecture'), videoUrl: httpsUrl, transcript: contentText.optional() })
    .strict(),
  z.object({ ...fields, kind: z.literal('notes'), lecture: label, body: contentText }).strict(),
  z
    .object({ ...fields, kind: z.literal('quiz'), lecture: label, questions: z.array(quizQuestion).min(1).max(100) })
    .strict(),
  z
    .object({
      ...fields,
      kind: z.literal('paper'),
      lecture: optionalLabel,
      year: z.number().int().min(1900).max(2200),
      instructions: z.string().max(5000).optional(),
      questions: z
        .array(
          z
            .object({
              label,
              text: contentText,
              marks: z.number().nonnegative(),
              pages: pageLinks,
              subparts: z
                .array(
                  z
                    .object({ label, text: contentText, marks: z.number().nonnegative(), pages: pageLinks })
                    .strict(),
                )
                .max(50)
                .optional(),
            })
            .strict(),
        )
        .min(1)
        .max(200),
    })
    .strict(),
])

export type LearningContentDocument = z.infer<typeof learningContentSchema>
export type QuizDocument = Extract<LearningContentDocument, { kind: 'quiz' }>
export type StudentQuizDocument = Omit<QuizDocument, 'questions'> & {
  questions: Pick<QuizDocument['questions'][number], 'text' | 'options' | 'pages'>[]
}
export type StudentContentDocument = Exclude<LearningContentDocument, QuizDocument> | StudentQuizDocument

const fieldNames: Record<string, string> = {
  title: 'Title',
  exam: 'Exam',
  subject: 'Subject',
  lecture: 'Linked lecture',
  videoUrl: 'Video link',
  body: 'Note text',
  year: 'Paper year',
  questions: 'Questions',
  text: 'Question text',
  options: 'Answer options',
  answerIndex: 'Correct answer',
  marks: 'Marks',
  label: 'Printed label',
  subparts: 'Question parts',
}

function explainIssue(issue: z.ZodIssue): string {
  const field = issue.path.at(-1)
  const [group, index] = issue.path
  const context = group === 'questions' && typeof index === 'number' ? `Question ${index + 1} · ` : ''
  const labelText =
    typeof field === 'number' ? `Option ${field + 1}` : (fieldNames[String(field)] ?? issue.path.join('.'))
  let message = issue.message
  if (issue.code === 'too_small' && issue.minimum === 1) message = 'Fill in this field.'
  if (issue.code === 'invalid_type') message = 'Enter a valid value.'
  if (field === 'videoUrl') message = 'Enter a video link that starts with https://.'
  if (field === 'questions' && issue.code === 'too_small') message = 'Add at least one question.'
  if (field === 'options' && issue.code === 'too_small') message = 'Add at least two answer options.'
  return labelText ? `${context}${labelText}: ${message}` : message
}

/** Validate a raw JSON string (import/paste) or an already-parsed value. */
export function validateLearningContent(
  raw: string | unknown,
): { content: LearningContentDocument | null; issues: string[] } {
  try {
    const parsed = learningContentSchema.safeParse(typeof raw === 'string' ? JSON.parse(raw) : raw)
    if (parsed.success) return { content: parsed.data, issues: [] }
    return { content: null, issues: parsed.error.issues.map(explainIssue) }
  } catch {
    return { content: null, issues: ['Enter valid JSON. Check quotation marks, commas and brackets.'] }
  }
}

export function newLearningContent(kind: ContentKind): Record<string, unknown> {
  const base = {
    schema: 'elite-exam-prep/learning-content',
    schemaVersion: 1,
    kind,
    title: '',
    exam: '',
    subject: '',
  }
  switch (kind) {
    case 'lecture':
      return { ...base, videoUrl: '' }
    case 'notes':
      return { ...base, lecture: '', body: '' }
    case 'quiz':
      return { ...base, lecture: '', questions: [{ text: '', options: ['', ''], answerIndex: 0, explanation: '' }] }
    case 'paper':
      return {
        ...base,
        year: new Date().getFullYear(),
        instructions: '',
        questions: [{ label: '1', text: '', marks: 1, pages: [] }],
      }
  }
}

/** Student projection: quiz questions keep only text/options/pages. Answer keys never leave the server. */
export function projectContentForStudent(doc: LearningContentDocument): StudentContentDocument {
  if (doc.kind !== 'quiz') return doc
  const quiz = doc as unknown as { questions: { text: string; options: string[]; pages?: number[] }[] }
  return {
    ...(doc as unknown as Record<string, unknown>),
    questions: quiz.questions.map((q) => ({ text: q.text, options: q.options, pages: q.pages })),
  } as unknown as StudentContentDocument
}

export interface QuizFeedback {
  answerIndex: number
  explanation?: string
}

export function gradeQuiz(
  doc: QuizDocument,
  answers: unknown,
): { score: number; total: number; feedback: QuizFeedback[] } | { error: string } {
  if (!Array.isArray(answers) || answers.length !== doc.questions.length) {
    return { error: 'Answer every question before submitting.' }
  }
  for (const [index, answer] of answers.entries()) {
    const options = doc.questions[index].options
    if (!Number.isInteger(answer) || (answer as number) < 0 || (answer as number) >= options.length) {
      return { error: 'Answer every question before submitting.' }
    }
  }
  const typed = answers as number[]
  const feedback = doc.questions.map(({ answerIndex, explanation }) => ({ answerIndex, explanation }))
  return {
    score: doc.questions.reduce((total, q, i) => total + Number(q.answerIndex === typed[i]), 0),
    total: doc.questions.length,
    feedback,
  }
}

/** Staleness guard: mutations must carry the revision the caller saw. */
export function checkRevision(
  current: number,
  expected: number | undefined,
): { ok: true } | { ok: false; error: string } {
  if (expected !== undefined && expected !== current) {
    return { ok: false, error: 'This item changed. Reload before trying again.' }
  }
  return { ok: true }
}

export function slugifyLearningContent(title: string, kind: ContentKind): string {
  const base = `${kind}-${title}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
  return base || `${kind}-content`
}

/** Pure placement resolution, shared by the import route and the seed. */
export function resolvePlacement(
  doc: LearningContentDocument,
  subjects: { id: string; name: string; qualificationName?: string | null }[],
  lectures: { id: string; subjectId: string; title: string }[],
): { subjectId: string | null; lectureId: string | null; issue?: string } {
  // The discriminated-union inference widens shared fields, so read
  // them through a structural view for placement matching.
  const d = doc as unknown as { subject: string; exam: string; qualification?: string }
  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()
  const candidates = subjects.filter((s) => same(s.name, d.subject))
  if (candidates.length === 0) {
    return { subjectId: null, lectureId: null, issue: 'Choose an exam and subject that exist in the curriculum.' }
  }
  // Prefer the subject whose qualification matches the document's exam
  // label (e.g. "A-Level") or its explicit qualification, when given.
  const subject =
    candidates.find((s) => d.exam && s.qualificationName && same(s.qualificationName, d.exam)) ??
    candidates.find((s) => d.qualification && s.qualificationName && same(s.qualificationName, d.qualification)) ??
    candidates[0]
  const title = doc.kind === 'lecture' ? doc.title : 'lecture' in doc ? doc.lecture : undefined
  const lecture = title
    ? lectures.find((l) => l.subjectId === subject.id && same(l.title, title))
    : undefined
  if (doc.kind !== 'lecture' && title && !lecture) {
    return { subjectId: subject.id, lectureId: null, issue: 'Choose a lecture that belongs to the selected subject.' }
  }
  return { subjectId: subject.id, lectureId: lecture?.id ?? null }
}

export interface QuizAttemptLike {
  score: number
  total: number
  at: string
}

export function scorePercent(attempt: Pick<QuizAttemptLike, 'score' | 'total'>): number {
  return attempt.total > 0 ? Math.round((attempt.score / attempt.total) * 100) : 0
}

export function newestAttempts<T extends QuizAttemptLike>(attempts: T[]): T[] {
  return [...attempts].sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
}

export function bestAttempt<T extends QuizAttemptLike>(attempts: T[]): T | undefined {
  return attempts.reduce<T | undefined>((best, attempt) => {
    if (!attempt.total) return best
    if (!best || attempt.score / attempt.total > best.score / best.total) return attempt
    return best
  }, undefined)
}
