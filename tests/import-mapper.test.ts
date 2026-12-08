import { describe, expect, it } from 'vitest'
import { mapPaper, mapQuestion, mapTopic, normalizeSlug, type LookupMaps } from '../src/lib/import-mapper'
import { parseCsvInvites, questionFilterSchema, submitAttemptSchema } from '../src/lib/validation'

const lookups: LookupMaps = {
  qualifications: new Map([['ib', 'qual-1']]),
  boards: new Map([['ib', 'board-1']]),
  subjects: new Map([['ib-mathematics-aa', 'subj-1']]),
  topics: new Map([['algebra', 'topic-1']]),
  papers: new Map([['ib-2025-p1', 'paper-1']]),
}

describe('import mapper', () => {
  it('normalizes slugs', () => {
    expect(normalizeSlug('  IB Mathematics: AA! ')).toBe('ib-mathematics-aa')
  })

  it('maps a valid question, resolving topic and paper ids', () => {
    const { question, skipped } = mapQuestion(
      {
        slug: 'Expand 2(x+1)',
        topicSlug: 'algebra',
        text: 'Expand $2(x+1)$.',
        answerType: 'algebraic',
        correctAnswer: '2*x+2',
        hints: ['Multiply out.'],
        workedSolution: '$2x+2$',
        marks: 2,
        difficulty: 'medium',
        paperSlug: 'ib-2025-p1',
      },
      lookups,
    )
    expect(skipped).toBeUndefined()
    expect(question).toMatchObject({
      slug: 'expand-2-x-1',
      topic: 'topic-1',
      paper: 'paper-1',
      answerType: 'algebraic',
      marks: 2,
    })
    expect(question?.hints).toEqual([{ hint: 'Multiply out.' }])
  })

  it('skips questions with unresolvable references instead of creating dangling rows', () => {
    const { question, skipped } = mapQuestion(
      { slug: 'bad', topicSlug: 'nope', text: 'x?', answerType: 'numeric', correctAnswer: '1' },
      lookups,
    )
    expect(question).toBeNull()
    expect(skipped?.reason).toMatch(/Unknown topicSlug/)
  })

  it('skips MCQs with fewer than 2 options and unknown answer types', () => {
    expect(mapQuestion({ slug: 'm', topicSlug: 'algebra', text: 'x?', answerType: 'mcq', correctAnswer: 'a', options: ['only'] }, lookups).question).toBeNull()
    expect(mapQuestion({ slug: 'm', topicSlug: 'algebra', text: 'x?', answerType: 'essay', correctAnswer: 'a' }, lookups).question).toBeNull()
  })

  it('maps topics and papers with resolved relationships', () => {
    expect(mapTopic({ slug: 'algebra', name: 'Algebra', subjectSlug: 'ib-mathematics-aa', syllabusWeight: 25 }, lookups).topic).toMatchObject({ subject: 'subj-1', syllabusWeight: 25 })
    expect(mapPaper({ slug: 'ib-2025-p1', boardSlug: 'ib', subjectSlug: 'ib-mathematics-aa', session: 'May/June', year: 2025, paperNumber: 1 }, lookups).paper).toMatchObject({ board: 'board-1', year: 2025 })
    expect(mapTopic({ slug: 'x', subjectSlug: 'missing' }, lookups).topic).toBeNull()
  })
})

describe('validation', () => {
  it('rejects attempts without a UUID clientAttemptId', () => {
    expect(submitAttemptSchema.safeParse({ questionId: 'q', response: '3', clientAttemptId: 'not-a-uuid' }).success).toBe(false)
    expect(submitAttemptSchema.safeParse({ questionId: 'q', response: '3', clientAttemptId: '00000000-0000-4000-8000-000000000001' }).success).toBe(true)
  })

  it('validates library filters and defaults pagination', () => {
    const parsed = questionFilterSchema.parse({ board: 'b1', page: '2' })
    expect(parsed.page).toBe(2)
    expect(parsed.limit).toBe(20)
    expect(questionFilterSchema.safeParse({ difficulty: 'impossible' }).success).toBe(false)
  })

  it('parses CSV invites, tolerating a header row and reporting bad rows', () => {
    const { rows, errors } = parseCsvInvites('name,email,class\nSara,sara@example.com,Year 11\nBad,not-an-email,Year 11\n')
    expect(rows).toHaveLength(1)
    expect(rows[0]).toEqual({ name: 'Sara', email: 'sara@example.com', className: 'Year 11' })
    expect(errors).toHaveLength(1)
  })

  it('keeps a quoted name with a comma as one field', () => {
    const { rows, errors } = parseCsvInvites('"Doe, Jane",jane@example.com,Year 11\n')
    expect(errors).toHaveLength(0)
    expect(rows).toEqual([{ name: 'Doe, Jane', email: 'jane@example.com', className: 'Year 11' }])
  })

  it('reports physical line numbers, counting the header as line 1', () => {
    const { errors } = parseCsvInvites('name,email,class\nGood,good@example.com,Year 11\nBad,not-an-email,Year 11\n')
    expect(errors).toHaveLength(1)
    expect(errors[0].line).toBe(3)
  })

  it('reports physical line numbers when a blank line precedes the bad row', () => {
    const { errors } = parseCsvInvites('name,email,class\n\nBad,not-an-email,Year 11\n')
    expect(errors).toHaveLength(1)
    expect(errors[0].line).toBe(3)
  })
})

  it('maps MCQ options to optionId (not id) so two MCQs can share option letters', () => {
    const opts = [{ id: 'a', label: '$1$' }, { id: 'b', label: '$2$' }]
    const first = mapQuestion({ slug: 'q1', topicSlug: 'algebra', text: 'x?', answerType: 'mcq', correctAnswer: 'a', options: opts }, lookups).question
    const second = mapQuestion({ slug: 'q2', topicSlug: 'algebra', text: 'y?', answerType: 'mcq', correctAnswer: 'b', options: opts }, lookups).question
    expect(first?.options).toEqual([{ optionId: 'a', label: '$1$' }, { optionId: 'b', label: '$2$' }])
    expect(second?.options).toEqual(first?.options)
    const spelled = mapQuestion({ slug: 'q3', topicSlug: 'algebra', text: 'z?', answerType: 'mcq', correctAnswer: 'a', options: [{ optionId: 'a', label: '$1$' }, { optionId: 'b', label: '$2$' }] }, lookups).question
    expect(spelled?.options?.[0]).toEqual({ optionId: 'a', label: '$1$' })
  })
