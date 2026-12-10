import { describe, expect, it } from 'vitest'
import {
  buildSessionQuestions,
  recommendNextTopic,
  type BuilderQuestion,
} from '../src/lib/session-builder'

const deterministic = () => 0.999999 // keeps shuffle order (near-identity)

function q(id: string, topicId: string, difficulty: BuilderQuestion['difficulty']): BuilderQuestion {
  return { id, topicId, difficulty, marks: 1 }
}

describe('buildSessionQuestions', () => {
  it('weights weakest / least-data topics first', () => {
    const questions = [
      q('strong-1', 'strong', 'easy'),
      q('weak-1', 'weak', 'easy'),
      q('weak-2', 'weak', 'easy'),
      q('new-1', 'new', 'easy'),
    ]
    const result = buildSessionQuestions({
      questions,
      masteryByTopic: [
        { topicId: 'strong', mastery: 0.9, attemptCount: 5 },
        { topicId: 'weak', mastery: 0.2, attemptCount: 5 },
        { topicId: 'new', mastery: null, attemptCount: 1 },
      ],
      recentCorrectQuestionIds: [],
      requestedLength: 2,
      random: deterministic,
    })
    // Insufficient-data topic first, then the weakest mastered topic.
    expect(result.questionIds[0]).toBe('new-1')
    expect(result.questionIds[1]).toBe('weak-1')
  })

  it('avoids questions answered correctly in the last 7 days when alternatives exist', () => {
    const questions = [q('recent', 't', 'easy'), q('fresh-1', 't', 'easy'), q('fresh-2', 't', 'easy')]
    const result = buildSessionQuestions({
      questions,
      masteryByTopic: [],
      recentCorrectQuestionIds: ['recent'],
      requestedLength: 2,
      random: deterministic,
    })
    expect(result.questionIds).toEqual(['fresh-1', 'fresh-2'])
  })

  it('fills from recently-correct questions when the pool is too small', () => {
    const questions = [q('recent', 't', 'easy'), q('fresh-1', 't', 'easy')]
    const result = buildSessionQuestions({
      questions,
      masteryByTopic: [],
      recentCorrectQuestionIds: ['recent'],
      requestedLength: 5,
      random: deterministic,
    })
    expect(result.questionIds).toHaveLength(2)
    expect(result.found).toBe(2)
    expect(result.shortfallMessage).toContain('Only 2 questions found')
  })

  it('balances difficulty roughly 40/40/20 when the pool allows it', () => {
    const questions = [
      ...Array.from({ length: 10 }, (_, i) => q(`e${i}`, 't', 'easy')),
      ...Array.from({ length: 10 }, (_, i) => q(`m${i}`, 't', 'medium')),
      ...Array.from({ length: 10 }, (_, i) => q(`h${i}`, 't', 'hard')),
    ]
    const result = buildSessionQuestions({
      questions,
      masteryByTopic: [],
      recentCorrectQuestionIds: [],
      requestedLength: 10,
      random: deterministic,
    })
    const counts = { easy: 0, medium: 0, hard: 0 }
    for (const id of result.questionIds) {
      const found = questions.find((x) => x.id === id)
      if (found) counts[found.difficulty]++
    }
    expect(counts.easy).toBe(4)
    expect(counts.medium).toBe(4)
    expect(counts.hard).toBe(2)
  })

  it('restricts to the requested topics', () => {
    const questions = [q('a1', 'a', 'easy'), q('b1', 'b', 'easy'), q('b2', 'b', 'easy')]
    const result = buildSessionQuestions({
      questions,
      masteryByTopic: [],
      recentCorrectQuestionIds: [],
      requestedLength: 5,
      topicIds: ['b'],
      random: deterministic,
    })
    expect(result.questionIds).toEqual(['b1', 'b2'])
    expect(result.found).toBe(2)
  })

  it('surfaces important questions first within a difficulty bucket', () => {
    const questions = [
      { ...q('plain-1', 't', 'easy') },
      { ...q('important-1', 't', 'easy'), isImportant: true },
      { ...q('plain-2', 't', 'easy') },
    ]
    const result = buildSessionQuestions({
      questions,
      masteryByTopic: [],
      recentCorrectQuestionIds: [],
      requestedLength: 1,
      random: deterministic,
    })
    // Length 1 with only easy questions: the hard-target fill
    // falls through to the shortfall fill, which uses selection
    // order — the important question wins.
    expect(result.questionIds).toEqual(['important-1'])
  })

  it('does not let importance override the fresh-first rule', () => {
    const questions = [
      { ...q('important-recent', 't', 'easy'), isImportant: true },
      { ...q('plain-fresh', 't', 'easy') },
    ]
    const result = buildSessionQuestions({
      questions,
      masteryByTopic: [],
      recentCorrectQuestionIds: ['important-recent'],
      requestedLength: 1,
      random: deterministic,
    })
    expect(result.questionIds).toEqual(['plain-fresh'])
  })

  it('keeps the previous order when nothing is flagged important', () => {
    const questions = [q('a', 't', 'easy'), q('b', 't', 'easy'), q('c', 't', 'easy')]
    const result = buildSessionQuestions({
      questions,
      masteryByTopic: [],
      recentCorrectQuestionIds: [],
      requestedLength: 2,
      random: deterministic,
    })
    expect(result.questionIds).toEqual(['a', 'b'])
  })

  it('returns an empty selection for an empty pool', () => {
    const result = buildSessionQuestions({
      questions: [],
      masteryByTopic: [],
      recentCorrectQuestionIds: [],
      requestedLength: 5,
      random: deterministic,
    })
    expect(result.questionIds).toEqual([])
    expect(result.shortfallMessage).toContain('Only 0 questions found')
  })
})

describe('recommendNextTopic', () => {
  it('recommends the lowest-mastery topic with a reason', () => {
    const rec = recommendNextTopic(
      [
        { topicId: 'a', mastery: 0.42, attemptCount: 5 },
        { topicId: 'b', mastery: 0.8, attemptCount: 5 },
      ],
      { a: 'Calculus', b: 'Algebra' },
    )
    expect(rec?.topicId).toBe('a')
    expect(rec?.reason).toBe('Lowest mastery: Calculus, 42%')
  })

  it('recommends a low-data topic with an action reason', () => {
    const rec = recommendNextTopic(
      [
        { topicId: 'a', mastery: 0.9, attemptCount: 5 },
        { topicId: 'b', mastery: null, attemptCount: 1 },
      ],
      { a: 'Algebra', b: 'Statistics' },
    )
    expect(rec?.topicId).toBe('b')
    expect(rec?.reason).toBe('Not enough data yet: Statistics, 1 of 3 attempts')
  })

  it('returns null with no performance data', () => {
    expect(recommendNextTopic([], {})).toBeNull()
  })
})
