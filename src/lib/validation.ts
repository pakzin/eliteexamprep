import { z } from 'zod'

export const submitAttemptSchema = z.object({
  questionId: z.string().min(1, 'questionId is required'),
  response: z.string().min(1, 'Answer is required.').max(2000),
  clientAttemptId: z.string().uuid('clientAttemptId must be a UUID'),
  source: z.enum(['practice', 'library', 'revision']).default('practice'),
})

export type SubmitAttemptInput = z.infer<typeof submitAttemptSchema>

export const questionFilterSchema = z.object({
  board: z.string().optional(),
  topic: z.string().optional(),
  year: z.coerce.number().int().min(2000).max(2100).optional(),
  difficulty: z.enum(['easy', 'medium', 'hard']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  search: z.string().max(200).optional(),
})

export type QuestionFilterInput = z.infer<typeof questionFilterSchema>

export const inviteSchema = z.object({
  email: z.string().email('Enter a valid email address.'),
  name: z.string().min(1).max(100).optional(),
  role: z.enum(['orgAdmin', 'teacher', 'student']),
  classId: z.string().min(1).optional(),
})

export type InviteInput = z.infer<typeof inviteSchema>

/** One CSV row: name,email,class */
export const csvInviteRowSchema = z.object({
  name: z.string().min(1, 'Name is required.'),
  email: z.string().email('Enter a valid email address.'),
  className: z.string().min(1, 'Class is required.'),
})

/**
 * Split one CSV record into fields, honouring double-quoted fields
 * (embedded commas, escaped `""` quotes). A name like `Doe, Jane`
 * must stay one field.
 */
function splitCsvRecord(record: string): string[] {
  const fields: string[] = []
  let field = ''
  let quoted = false
  for (let i = 0; i < record.length; i++) {
    const ch = record[i]
    if (quoted) {
      if (ch === '"') {
        if (record[i + 1] === '"') {
          field += '"'
          i++
        } else {
          quoted = false
        }
      } else {
        field += ch
      }
    } else if (ch === '"') {
      quoted = true
    } else if (ch === ',') {
      fields.push(field.trim())
      field = ''
    } else {
      field += ch
    }
  }
  fields.push(field.trim())
  return fields
}

export function parseCsvInvites(text: string): {
  rows: { name: string; email: string; className: string }[]
  errors: { line: number; message: string }[]
} {
  const rows: { name: string; email: string; className: string }[] = []
  const errors: { line: number; message: string }[] = []
  // Physical line numbers: the header (when present) is line 1, so
  // the first data row reports line 2. Blank lines are skipped but
  // still count towards the physical numbering.
  const lines = text.split(/\r?\n/)
  lines.forEach((rawLine, index) => {
    const lineNo = index + 1
    const line = rawLine.trim()
    if (line.length === 0) return
    // Tolerate a header row: name,email,class
    if (index === 0 && /^name\s*,\s*email\s*,\s*class/i.test(line)) return
    const [name = '', email = '', className = ''] = splitCsvRecord(line)
    const parsed = csvInviteRowSchema.safeParse({ name, email, className })
    if (parsed.success) rows.push(parsed.data)
    else errors.push({ line: lineNo, message: parsed.error.issues.map((i) => i.message).join('; ') })
  })
  return { rows, errors }
}

export const createClassSchema = z.object({
  name: z.string().min(1, 'Class name is required.').max(100),
  teacherIds: z.array(z.string()).default([]),
  examAccessId: z.string().min(1).optional(),
})

export const updateProfileSchema = z.object({
  name: z.string().min(1, 'Name is required.').max(100),
  examDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Exam date must be YYYY-MM-DD.').optional().nullable(),
})

export const bookmarkSchema = z.object({
  questionId: z.string().min(1),
})

export const hintUnlockSchema = z.object({
  questionId: z.string().min(1),
  hintIndex: z.number().int().min(0),
})

export const studyFilterSchema = z.object({
  id: z.string().optional(),
  kind: z.enum(['lecture', 'notes', 'quiz', 'paper']).optional(),
  subject: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(100),
})

export type StudyFilterInput = z.infer<typeof studyFilterSchema>

export const completeStudySchema = z.object({
  contentId: z.string().min(1, 'contentId is required'),
  revision: z.number().int().min(0),
})

export type CompleteStudyInput = z.infer<typeof completeStudySchema>

export const submitQuizSchema = z.object({
  contentId: z.string().min(1, 'contentId is required'),
  revision: z.number().int().min(0),
  answers: z.array(z.number().int()).min(1, 'Answer every question before submitting.'),
  clientAttemptId: z.string().uuid('clientAttemptId must be a UUID').optional(),
})

export type SubmitQuizInput = z.infer<typeof submitQuizSchema>

export const createSessionSchema = z.object({
  subjectId: z.string().min(1, 'Choose a subject.'),
  topicIds: z.array(z.string().min(1)).min(1, 'Choose at least one topic.').max(20),
  length: z.enum(['5', '10', '20']).transform((v) => Number(v)),
  mode: z.enum(['practice', 'timed', 'review']).default('practice'),
  assignmentId: z.string().min(1).optional(),
})

export type CreateSessionInput = z.infer<typeof createSessionSchema>

export const answerSessionSchema = z.object({
  sessionId: z.string().min(1),
  questionId: z.string().min(1),
  /** Single-part answer. */
  response: z.string().max(2000).optional(),
  /** Multi-part answers, one per part, in part order. */
  responses: z.array(z.string().max(2000)).optional(),
  clientAttemptId: z.string().uuid('clientAttemptId must be a UUID'),
  /** Index of the question in the session (guards against stale clients). */
  index: z.number().int().min(0).optional(),
  /** Hints revealed before answering (logged with the answer). */
  hintsUsed: z.number().int().min(0).max(20).optional(),
})

export type AnswerSessionInput = z.infer<typeof answerSessionSchema>

export const createAssignmentSchema = z.object({
  classId: z.string().min(1, 'Choose a class.'),
  title: z.string().min(1, 'Title is required.').max(120),
  type: z.enum(['topicPractice', 'quiz', 'studyItem']),
  topicIds: z.array(z.string()).default([]),
  quizId: z.string().optional(),
  studyItemId: z.string().optional(),
  questionCount: z.coerce.number().int().min(1).max(50).default(10),
  dueAt: z.string().min(1, 'Due date is required.'),
})

export type CreateAssignmentInput = z.infer<typeof createAssignmentSchema>

export const teacherNotesSchema = z.object({
  teacherNotes: z.string().max(4000, 'Notes must be 4000 characters or fewer.'),
})

export type TeacherNotesInput = z.infer<typeof teacherNotesSchema>

/**
 * Per-user UI state persisted server-side (Sprint 2): welcome-tour seen
 * and onboarding-checklist dismissal. Partial updates merge: each key is
 * optional, unknown keys are rejected, and the stored value is always the
 * merge of the previous preferences with the validated patch.
 */
export const uiPreferencesSchema = z
  .object({
    tourSeen: z.boolean().optional(),
    onboardingDismissed: z.boolean().optional(),
  })
  .strict()

export type UiPreferencesInput = z.infer<typeof uiPreferencesSchema>

export const forgotPasswordSchema = z.object({
  email: z.string().email('Enter a valid email address.'),
})

export const loginSchema = z.object({
  email: z.string().email('Enter a valid email address.'),
  password: z.string().min(1, 'Enter your password.'),
})

export type LoginInput = z.infer<typeof loginSchema>

export const setPasswordSchema = z
  .object({
    password: z.string().min(8, 'Password must be at least 8 characters.'),
    confirmPassword: z.string().min(1, 'Confirm your password.'),
  })
  .refine((v) => v.password === v.confirmPassword, {
    message: 'Passwords do not match.',
    path: ['confirmPassword'],
  })

export type SetPasswordInput = z.infer<typeof setPasswordSchema>

/** One part of a multi-part question (stored as JSON on the question). */
export const questionPartSchema = z.object({
  label: z.string().min(1).max(10),
  text: z.string().min(1).max(5000).optional(),
  answerType: z.enum(['numeric', 'mcq', 'algebraic']),
  correctAnswer: z.string().min(1),
  tolerance: z.number().positive().optional().nullable(),
  options: z.array(z.object({ optionId: z.string().min(1), label: z.string().min(1) })).optional(),
  hints: z.array(z.object({ hint: z.string().min(1) })).optional(),
  workedSolution: z.string().optional(),
  marks: z.number().int().min(1).default(1),
})

export type QuestionPart = z.infer<typeof questionPartSchema>

export const questionPartsSchema = z.array(questionPartSchema).min(2).max(10)

export const importLearningContentSchema = z.object({
  json: z.string().min(1, 'Paste or upload the JSON document.').max(500_000),
  publish: z.boolean().default(false),
  slug: z
    .string()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug may only use lowercase letters, numbers and hyphens.')
    .max(100)
    .optional(),
})

export type ImportLearningContentInput = z.infer<typeof importLearningContentSchema>
