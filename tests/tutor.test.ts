import { describe, expect, it } from 'vitest'
import {
  assignmentHref,
  buildTutorGuidance,
  tutorChatFraming,
  type TutorGuidanceInput,
} from '../src/lib/tutor'

const base: TutorGuidanceInput = {
  weakestTopic: { topicId: 't1', topicName: 'Algebra', subjectName: 'Mathematics', mastery: 0.4, attemptCount: 8 },
  dueReviewCount: 3,
  unresolvedMistakes: [{ questionId: 'q1', topicName: 'Algebra', correctAfterWrong: 1, totalAttempts: 3 }],
  assignments: [
    { title: 'Algebra homework', type: 'topicPractice', topicIds: ['t1'], dueAt: '2027-04-10T00:00:00.000Z' },
  ],
  now: new Date('2027-04-05T12:00:00.000Z'),
}

describe('buildTutorGuidance', () => {
  it('orders overdue assignments first, then reviews, weakest topic, mistakes, upcoming work', () => {
    const items = buildTutorGuidance({
      ...base,
      assignments: [
        { title: 'Overdue quiz', type: 'quiz', quizId: 'c1', dueAt: '2027-04-01T00:00:00.000Z' },
        { title: 'Next homework', type: 'topicPractice', topicIds: ['t1'], dueAt: '2027-04-10T00:00:00.000Z' },
      ],
    })
    expect(items.map((i) => i.kind)).toEqual(['assignment', 'review', 'weakTopic', 'mistake', 'assignment'])
    expect(items[0].title).toBe('Overdue quiz')
    expect(items[0].reason).toContain('Overdue')
    expect(items[0].href).toBe('/app/study/c1')
    expect(items[1].reason).toContain('3 reviews due')
  })

  it('resumes an in-progress session before everything else', () => {
    const items = buildTutorGuidance({
      ...base,
      activeSession: { id: 's1', mode: 'timed', currentIndex: 2, total: 10 },
    })
    expect(items[0]).toMatchObject({ kind: 'resume', href: '/app/practice/session/s1' })
    expect(items[0].reason).toContain('question 3 of 10')
  })

  it('grounds the weakest-topic reason in mastery and attempts', () => {
    const items = buildTutorGuidance({ ...base, dueReviewCount: 0, unresolvedMistakes: [], assignments: [] })
    expect(items[0].reason).toContain('40% mastery over 8 attempts')
    expect(items[0].href).toBe('/app/practice/new?topics=t1')
  })

  it('says too little data instead of a mastery number', () => {
    const items = buildTutorGuidance({
      ...base,
      weakestTopic: { topicId: 't2', topicName: 'Geometry', mastery: null, attemptCount: 1 },
      dueReviewCount: 0,
      unresolvedMistakes: [],
      assignments: [],
    })
    expect(items[0].reason).toContain('Only 1 of 3 attempts')
    expect(items[0].reason).not.toContain('% mastery')
  })

  it('caps at five items', () => {
    const items = buildTutorGuidance({
      ...base,
      assignments: [
        { title: 'A1', type: 'topicPractice', dueAt: '2027-04-01T00:00:00.000Z' },
        { title: 'A2', type: 'topicPractice', dueAt: '2027-04-02T00:00:00.000Z' },
        { title: 'A3', type: 'topicPractice', dueAt: '2027-04-06T00:00:00.000Z' },
        { title: 'A4', type: 'topicPractice', dueAt: '2027-04-07T00:00:00.000Z' },
        { title: 'A5', type: 'topicPractice', dueAt: '2027-04-08T00:00:00.000Z' },
      ],
    })
    expect(items).toHaveLength(5)
  })

  it('falls back to a first-session prompt with no data at all', () => {
    const items = buildTutorGuidance({
      weakestTopic: null,
      dueReviewCount: 0,
      unresolvedMistakes: [],
      assignments: [],
    })
    expect(items).toEqual([
      {
        kind: 'start',
        title: 'Start your first practice session',
        reason: 'No attempts yet — a short session gives the tutor something personal to work with.',
        href: '/app/practice/new',
      },
    ])
  })
})

describe('assignmentHref', () => {
  it('links topic practice, quizzes and study items to their pages', () => {
    expect(assignmentHref({ type: 'topicPractice', topicIds: ['t1', 't2'] })).toBe('/app/practice/new?topics=t1,t2')
    expect(assignmentHref({ type: 'quiz', quizId: 'c9' })).toBe('/app/study/c9')
    expect(assignmentHref({ type: 'studyItem', studyItemId: 'c8' })).toBe('/app/study/c8')
    expect(assignmentHref({ type: 'topicPractice' })).toBe('/app')
  })
})

describe('tutorChatFraming', () => {
  it('forbids answers in quiz context', () => {
    const framing = tutorChatFraming('quiz', 'Algebra')
    expect(framing).toContain('small hint')
    expect(framing).toContain('Never state')
    expect(framing).toContain('Algebra')
  })

  it('allows full explanations for lectures and notes', () => {
    expect(tutorChatFraming('lecture')).toContain('Explain fully')
    expect(tutorChatFraming('notes')).toContain('Explain fully')
  })

  it('never carries answer-key fields in the framing itself', () => {
    for (const kind of ['quiz', 'lecture', 'notes', 'general'] as const) {
      const framing = tutorChatFraming(kind)
      expect(framing).not.toMatch(/correctAnswer|answerIndex/)
    }
  })
})
