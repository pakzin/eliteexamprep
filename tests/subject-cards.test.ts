import { describe, expect, it } from 'vitest'
import { buildSubjectCards, examLabelForSubject, subjectMotif } from '../src/lib/subject-cards'

describe('examLabelForSubject', () => {
  it('joins qualification and board', () => {
    expect(examLabelForSubject({ id: '1', name: 'Maths', qualificationName: 'A-Level', boardName: 'Cambridge' })).toBe(
      'A-Level · Cambridge',
    )
  })

  it('collapses a repeated qualification/board name', () => {
    expect(
      examLabelForSubject({
        id: '1',
        name: 'IB Mathematics: Analysis and Approaches',
        qualificationName: 'International Baccalaureate',
        boardName: 'International Baccalaureate',
      }),
    ).toBe('International Baccalaureate')
  })

  it('omits missing parts', () => {
    expect(examLabelForSubject({ id: '1', name: 'Maths', qualificationName: 'IGCSE' })).toBe('IGCSE')
    expect(examLabelForSubject({ id: '1', name: 'Maths' })).toBe('')
  })
})

describe('subjectMotif', () => {
  it('is stable and in range', () => {
    expect(subjectMotif('subject-abc')).toBe(subjectMotif('subject-abc'))
    expect(subjectMotif('subject-abc')).toBeGreaterThanOrEqual(0)
    expect(subjectMotif('subject-abc')).toBeLessThan(4)
  })
})

describe('buildSubjectCards', () => {
  const subjects = [
    { id: 's2', name: 'Physics', qualificationName: 'A-Level', boardName: 'Edexcel' },
    { id: 's1', name: 'Mathematics', qualificationName: 'A-Level', boardName: 'Cambridge' },
  ]

  it('counts by kind, sorted by subject name', () => {
    const cards = buildSubjectCards({
      subjects,
      resources: [
        { id: 'r1', kind: 'lecture', subjectId: 's1' },
        { id: 'r2', kind: 'notes', subjectId: 's1' },
        { id: 'r3', kind: 'quiz', subjectId: 's1' },
        { id: 'r4', kind: 'paper', subjectId: 's1' },
        { id: 'r5', kind: 'quiz', subjectId: 's2' },
      ],
      completedIds: new Set(['r1']),
      attemptedIds: new Set(['r3']),
    })
    expect(cards.map((c) => c.subjectName)).toEqual(['Mathematics', 'Physics'])
    const maths = cards[0]!
    expect(maths.examLabel).toBe('A-Level · Cambridge')
    expect(maths.counts).toEqual({ lecture: 1, notes: 1, quiz: 1, paper: 1 })
    expect(maths.total).toBe(4)
    expect(maths.doneCount).toBe(2)
    expect(maths.progressPercent).toBe(50)
    expect(cards[1]!.total).toBe(1)
    expect(cards[1]!.progressPercent).toBe(0)
  })

  it('reports null progress for an empty subject', () => {
    const [card] = buildSubjectCards({ subjects, resources: [], completedIds: new Set(), attemptedIds: new Set() })
    expect(card!.total).toBe(0)
    expect(card!.progressPercent).toBeNull()
    expect(card!.doneCount).toBe(0)
  })

  it('ignores unknown kinds and unassigned resources', () => {
    const [card] = buildSubjectCards({
      subjects: [subjects[1]!],
      resources: [
        { id: 'r1', kind: 'worksheet', subjectId: 's1' },
        { id: 'r2', kind: 'quiz', subjectId: null },
        { id: 'r3', kind: 'quiz', subjectId: 'other' },
      ],
      completedIds: new Set(),
      attemptedIds: new Set(['r1', 'r2', 'r3']),
    })
    expect(card!.total).toBe(0)
  })

  it('counts an attempted paper as done', () => {
    const [card] = buildSubjectCards({
      subjects: [subjects[1]!],
      resources: [{ id: 'r1', kind: 'paper', subjectId: 's1' }],
      completedIds: new Set(),
      attemptedIds: new Set(['r1']),
    })
    expect(card!.doneCount).toBe(1)
    expect(card!.progressPercent).toBe(100)
  })
})
