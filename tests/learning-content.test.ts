import { describe, expect, it } from 'vitest'
import {
  canStudentReadContent,
  type Actor,
  type ExamAccessLike,
  type OrganizationLike,
} from '../src/lib/access-rules'
import {
  bestAttempt,
  checkRevision,
  gradeQuiz,
  newestAttempts,
  projectContentForStudent,
  resolvePlacement,
  scorePercent,
  validateLearningContent,
  type LearningContentDocument,
  type QuizDocument,
} from '../src/lib/learning-content'

const base = {
  schema: 'elite-exam-prep/learning-content',
  schemaVersion: 1,
  title: 'Algebra basics',
  exam: 'A-Level',
  subject: 'Mathematics',
} as const

const quizDoc = {
  ...base,
  kind: 'quiz',
  lecture: 'Algebra basics',
  questions: [
    { text: 'What is 2 + 3?', options: ['4', '5'], answerIndex: 1, explanation: '2 + 3 = 5.' },
    { text: 'What is 3 × 4?', options: ['10', '12', '14'], answerIndex: 1 },
  ],
}

const lectureDoc = {
  ...base,
  kind: 'lecture',
  videoUrl: 'https://example.com/video',
  transcript: 'Welcome to algebra.',
}

const notesDoc = {
  ...base,
  kind: 'notes',
  lecture: 'Algebra basics',
  body: 'Some notes.',
}

const paperDoc = {
  ...base,
  kind: 'paper',
  year: 2024,
  instructions: 'Answer all questions.',
  questions: [
    {
      label: '1',
      text: 'Solve x + 2 = 5.',
      marks: 2,
      pages: [3],
      subparts: [{ label: 'a', text: 'Find x.', marks: 1 }],
    },
  ],
}

describe('learning content validation', () => {
  it('accepts a valid document of each kind', () => {
    for (const doc of [quizDoc, lectureDoc, notesDoc, paperDoc]) {
      const { content, issues } = validateLearningContent(doc)
      expect(issues).toEqual([])
      expect(content).not.toBeNull()
    }
  })

  it('accepts a JSON string', () => {
    const { content } = validateLearningContent(JSON.stringify(quizDoc))
    expect(content?.kind).toBe('quiz')
  })

  it('rejects malformed JSON with a friendly message', () => {
    const { content, issues } = validateLearningContent('{oops')
    expect(content).toBeNull()
    expect(issues[0]).toContain('valid JSON')
  })

  it('rejects a non-https video link', () => {
    const { content, issues } = validateLearningContent({ ...lectureDoc, videoUrl: 'http://example.com/v' })
    expect(content).toBeNull()
    expect(issues.join(' ')).toContain('https://')
  })

  it('rejects a quiz answer index outside the options', () => {
    const { content, issues } = validateLearningContent({
      ...quizDoc,
      questions: [{ text: 'Q?', options: ['a', 'b'], answerIndex: 5 }],
    })
    expect(content).toBeNull()
    expect(issues.join(' ')).toContain('Correct answer')
  })

  it('rejects a quiz with no questions', () => {
    const { content } = validateLearningContent({ ...quizDoc, questions: [] })
    expect(content).toBeNull()
  })

  it('rejects an unknown schema version', () => {
    const { content } = validateLearningContent({ ...quizDoc, schemaVersion: 2 })
    expect(content).toBeNull()
  })

  it('rejects unknown extra fields', () => {
    const { content } = validateLearningContent({ ...quizDoc, surprise: true })
    expect(content).toBeNull()
  })
})

describe('student projection and grading', () => {
  it('strips answer keys and explanations from quizzes, keeping pages', () => {
    const { content } = validateLearningContent({
      ...quizDoc,
      questions: [{ text: 'Q?', options: ['a', 'b'], answerIndex: 0, explanation: 'Why.', pages: [2] }],
    })
    const projected = projectContentForStudent(content as LearningContentDocument)
    expect(projected.kind).toBe('quiz')
    if (projected.kind === 'quiz') {
      expect(projected.questions[0]).toEqual({ text: 'Q?', options: ['a', 'b'], pages: [2] })
      expect('answerIndex' in projected.questions[0]).toBe(false)
    }
  })

  it('leaves lectures, notes and papers untouched', () => {
    const { content } = validateLearningContent(lectureDoc)
    expect(projectContentForStudent(content as LearningContentDocument)).toEqual(content)
  })

  it('grades a quiz and returns feedback with explanations', () => {
    const { content } = validateLearningContent(quizDoc)
    const graded = gradeQuiz(content as QuizDocument, [1, 0])
    expect(graded).toEqual({
      score: 1,
      total: 2,
      feedback: [
        { answerIndex: 1, explanation: '2 + 3 = 5.' },
        { answerIndex: 1, explanation: undefined },
      ],
    })
  })

  it('rejects incomplete or out-of-range answers', () => {
    const { content } = validateLearningContent(quizDoc)
    expect(gradeQuiz(content as QuizDocument, [1])).toEqual({ error: expect.stringContaining('every question') })
    expect(gradeQuiz(content as QuizDocument, [1, 9])).toEqual({ error: expect.stringContaining('every question') })
    expect(gradeQuiz(content as QuizDocument, [1.5, 1])).toEqual({ error: expect.stringContaining('every question') })
  })
})

describe('revision guard and attempt helpers', () => {
  it('accepts a matching or absent expected revision', () => {
    expect(checkRevision(3, 3).ok).toBe(true)
    expect(checkRevision(3, undefined).ok).toBe(true)
  })

  it('rejects a stale revision', () => {
    const stale = checkRevision(4, 3)
    expect(stale.ok).toBe(false)
    if (!stale.ok) expect(stale.error).toContain('changed')
  })

  it('computes latest and best attempts', () => {
    const attempts = [
      { score: 1, total: 2, at: '2026-01-01T00:00:00.000Z' },
      { score: 2, total: 2, at: '2026-01-02T00:00:00.000Z' },
    ]
    expect(scorePercent(attempts[0])).toBe(50)
    expect(newestAttempts(attempts)[0].at).toContain('2026-01-02')
    expect(bestAttempt(attempts)?.score).toBe(2)
  })
})

describe('student study-content access', () => {
  const org: OrganizationLike = { id: 'org-a', type: 'institute', status: 'active' }
  const student: Actor = { id: 's1', role: 'student', organizationId: 'org-a', status: 'active' }
  const grant: ExamAccessLike = {
    organizationId: 'org-a',
    subjectId: 'maths',
    seatLimit: 10,
    startDate: new Date(Date.now() - 86400000).toISOString(),
    endDate: new Date(Date.now() + 86400000).toISOString(),
    isActive: true,
  }
  const content = { id: 'c1', subjectId: 'maths', status: 'published' as const, isActive: true }

  it('allows published, granted, active content', () => {
    expect(canStudentReadContent(student, content, [grant], org)).toBe(true)
  })

  it('hides drafts, even with a live grant', () => {
    expect(canStudentReadContent(student, { ...content, status: 'draft' }, [grant], org)).toBe(false)
  })

  it('hides inactive content, expired grants and suspended organizations', () => {
    expect(canStudentReadContent(student, { ...content, isActive: false }, [grant], org)).toBe(false)
    expect(
      canStudentReadContent(student, content, [{ ...grant, endDate: new Date(Date.now() - 1000).toISOString() }], org),
    ).toBe(false)
    expect(canStudentReadContent(student, content, [grant], { ...org, status: 'suspended' })).toBe(false)
  })

  it('denies other subjects and non-student roles', () => {
    expect(canStudentReadContent(student, { ...content, subjectId: 'physics' }, [grant], org)).toBe(false)
    expect(canStudentReadContent({ ...student, role: 'teacher' }, content, [grant], org)).toBe(false)
  })
})

describe('placement resolution', () => {
  const subjects = [
    { id: 's-ib', name: 'Mathematics', qualificationName: 'IB' },
    { id: 's-al', name: 'Mathematics', qualificationName: 'A-Level' },
  ]
  const lectures = [{ id: 'l1', subjectId: 's-al', title: 'Algebra basics' }]

  it('prefers the subject whose qualification matches the exam label', () => {
    const { content } = validateLearningContent(quizDoc)
    const placed = resolvePlacement(content as LearningContentDocument, subjects, lectures)
    expect(placed.subjectId).toBe('s-al')
    expect(placed.lectureId).toBe('l1')
  })

  it('reports a missing subject', () => {
    const { content } = validateLearningContent({ ...quizDoc, subject: 'Physics' })
    const placed = resolvePlacement(content as LearningContentDocument, subjects, lectures)
    expect(placed.subjectId).toBeNull()
    expect(placed.issue).toBeTruthy()
  })

  it('reports a lecture that does not belong to the subject', () => {
    const { content } = validateLearningContent({ ...quizDoc, lecture: 'No such lecture' })
    const placed = resolvePlacement(content as LearningContentDocument, subjects, lectures)
    expect(placed.issue).toContain('lecture')
  })
})
