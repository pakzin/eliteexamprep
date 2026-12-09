import { describe, expect, it } from 'vitest'
import { isDueSoon, splitByDueDate, summarizeMasteryBySubject, todayHeroLine, withWeakestTopicNames } from '../src/lib/today-summary'

describe('summarizeMasteryBySubject', () => {
  it('averages mastery per subject and sorts weakest first', () => {
    const summaries = summarizeMasteryBySubject([
      { subjectId: 's1', subjectName: 'Maths', topicId: 't1', mastery: 0.9, attemptCount: 5 },
      { subjectId: 's1', subjectName: 'Maths', topicId: 't2', mastery: 0.4, attemptCount: 4 },
      { subjectId: 's2', subjectName: 'Physics', topicId: 't3', mastery: 0.8, attemptCount: 6 },
    ])
    expect(summaries.map((s) => s.subjectName)).toEqual(['Maths', 'Physics'])
    expect(summaries[0]!.averageMastery).toBeCloseTo(0.65)
    expect(summaries[0]!.topicCount).toBe(2)
    expect(summaries[0]!.totalAttempts).toBe(9)
    expect(summaries[0]!.weakestTopicId).toBe('t2')
    expect(summaries[1]!.label).toBe('Secure')
  })

  it('reports null average when no topic has mastery', () => {
    const [summary] = summarizeMasteryBySubject([
      { subjectId: 's1', subjectName: 'Maths', topicId: 't1', mastery: null, attemptCount: 1 },
    ])
    expect(summary!.averageMastery).toBeNull()
    expect(summary!.label).toBe('Insufficient data')
    expect(summary!.weakestTopicId).toBe('t1')
  })

  it('does not let totals across topics fake a Secure label', () => {
    const [summary] = summarizeMasteryBySubject([
      { subjectId: 's1', subjectName: 'Maths', topicId: 't1', mastery: 1, attemptCount: 1 },
      { subjectId: 's1', subjectName: 'Maths', topicId: 't2', mastery: 1, attemptCount: 1 },
    ])
    expect(summary!.averageMastery).toBe(1)
    expect(summary!.label).toBe('Insufficient data')
  })

  it('puts no-data subjects last', () => {
    const summaries = summarizeMasteryBySubject([
      { subjectId: 's1', subjectName: 'Maths', topicId: 't1', mastery: null, attemptCount: 0 },
      { subjectId: 's2', subjectName: 'Physics', topicId: 't2', mastery: 0.3, attemptCount: 4 },
    ])
    expect(summaries.map((s) => s.subjectName)).toEqual(['Physics', 'Maths'])
  })

  it('resolves weakest topic names', () => {
    const summaries = withWeakestTopicNames(
      summarizeMasteryBySubject([
        { subjectId: 's1', subjectName: 'Maths', topicId: 't1', mastery: 0.2, attemptCount: 4 },
      ]),
      { t1: 'Algebra basics' },
    )
    expect(summaries[0]!.weakestTopicName).toBe('Algebra basics')
  })
})

describe('splitByDueDate', () => {
  const now = '2027-04-06T10:00:00.000Z'

  it('splits overdue, due-soon and upcoming', () => {
    const split = splitByDueDate(
      [
        { dueAt: '2027-04-05T10:00:00.000Z', title: 'past' },
        { dueAt: '2027-04-07T10:00:00.000Z', title: 'soon' },
        { dueAt: '2027-04-20T10:00:00.000Z', title: 'later' },
      ],
      { now },
    )
    expect(split.overdue.map((i) => i.title)).toEqual(['past'])
    expect(split.dueSoon.map((i) => i.title)).toEqual(['soon'])
    expect(split.upcoming.map((i) => i.title)).toEqual(['later'])
  })

  it('treats exactly-now as due soon, not overdue', () => {
    const split = splitByDueDate([{ dueAt: now }], { now })
    expect(split.overdue).toEqual([])
    expect(split.dueSoon).toHaveLength(1)
  })
})

describe('isDueSoon', () => {
  const now = '2027-04-06T10:00:00.000Z'

  it('is true within 3 days, false when overdue or far away', () => {
    expect(isDueSoon('2027-04-08T10:00:00.000Z', { now })).toBe(true)
    expect(isDueSoon('2027-04-05T10:00:00.000Z', { now })).toBe(false)
    expect(isDueSoon('2027-04-20T10:00:00.000Z', { now })).toBe(false)
  })
})

describe('todayHeroLine', () => {
  it('leads with reviews and overdue work', () => {
    expect(todayHeroLine({ dueReviews: 2, overdueCount: 1, dueSoonCount: 0, streak: 3 })).toContain('2 reviews due')
    expect(todayHeroLine({ dueReviews: 2, overdueCount: 1, dueSoonCount: 0, streak: 3 })).toContain('1 assignment overdue')
  })

  it('mentions due-soon only when nothing is overdue', () => {
    expect(todayHeroLine({ dueReviews: 0, overdueCount: 0, dueSoonCount: 2, streak: 0 })).toContain('2 assignments due soon')
  })

  it('stays honest with a calm day', () => {
    expect(todayHeroLine({ dueReviews: 0, overdueCount: 0, dueSoonCount: 0, streak: 0 })).toContain('Nothing urgent today')
    expect(todayHeroLine({ dueReviews: 0, overdueCount: 0, dueSoonCount: 0, streak: 5 })).toContain('5-day streak')
  })
})
