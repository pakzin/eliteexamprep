/**
 * Practice-session question selection — pure and unit-tested.
 *
 * Rules (from the iteration brief):
 * - Only questions the caller passes in are ever selected; the caller
 *   (the session route) is responsible for grant-scoping them.
 * - Weight towards topics with the lowest mastery, or too little data
 *   (fewer than 3 attempts / no mastery yet): those topics go first.
 * - Avoid repeating a question the student answered correctly in the
 *   last 7 days, unless there are too few other questions to fill the
 *   session — then recently-correct questions fill the remainder last.
 * - Balance difficulty roughly 40% easy / 40% medium / 20% hard when
 *   the pool allows it; when a bucket is short, the remainder is
 *   filled from the other buckets in topic-priority order.
 * - If the pool is smaller than the requested length, use what exists
 *   and report how many were found.
 */

export type Difficulty = 'easy' | 'medium' | 'hard'

export interface BuilderQuestion {
  id: string
  topicId: string
  subjectId?: string
  difficulty: Difficulty
  marks?: number
  /**
   * Importance for session weighting: true when the question is
   * human-flagged (isImportant) OR its automatic frequency signal
   * meets the threshold (see src/lib/question-importance.ts). The
   * caller resolves the two signals into this one boolean; the
   * builder stays agnostic about how it was set. Important
   * questions sort ahead of unflagged ones within their difficulty
   * bucket, after the fresh-first rule — weighting, not a
   * guarantee: difficulty balance and topic priority still apply.
   */
  isImportant?: boolean
}

export interface TopicMasteryInput {
  topicId: string
  /** Recency-weighted accuracy 0–1, or null when there is no data. */
  mastery: number | null
  attemptCount: number
}

export interface BuildSessionInput {
  questions: BuilderQuestion[]
  masteryByTopic: TopicMasteryInput[]
  /** Ids answered correctly in the last 7 days. */
  recentCorrectQuestionIds: Iterable<string>
  requestedLength: number
  /** Restrict to these topics when given. */
  topicIds?: string[]
  /** Injected for deterministic tests; defaults to Math.random. */
  random?: () => number
}

export interface BuildSessionResult {
  questionIds: string[]
  /** How many questions were available before selection. */
  found: number
  requested: number
  /** Set when fewer questions were found than requested. */
  shortfallMessage?: string
}

/** Topic priority: insufficient data first, then lowest mastery first. */
export function topicPriority(mastery: TopicMasteryInput | undefined): number {
  if (!mastery || mastery.attemptCount < 3 || mastery.mastery === null) return -1
  return mastery.mastery
}

export function recommendNextTopic(
  performances: TopicMasteryInput[],
  topicNames: Record<string, string>,
): { topicId: string; reason: string; mastery: number | null; attemptCount: number } | null {
  if (performances.length === 0) return null
  const sorted = [...performances].sort((a, b) => {
    const pa = topicPriority(a)
    const pb = topicPriority(b)
    if (pa !== pb) return pa - pb
    return a.attemptCount - b.attemptCount
  })
  const pick = sorted[0]
  const name = topicNames[pick.topicId] ?? 'this topic'
  if (pick.attemptCount < 3 || pick.mastery === null) {
    return {
      topicId: pick.topicId,
      reason: `Not enough data yet: ${name}, ${pick.attemptCount} of 3 attempts`,
      mastery: pick.mastery,
      attemptCount: pick.attemptCount,
    }
  }
  return {
    topicId: pick.topicId,
    reason: `Lowest mastery: ${name}, ${Math.round(pick.mastery * 100)}%`,
    mastery: pick.mastery,
    attemptCount: pick.attemptCount,
  }
}

function shuffle<T>(items: T[], random: () => number): T[] {
  const arr = [...items]
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[arr[i], arr[j]] = [arr[j], arr[i]]
  }
  return arr
}

const DIFFICULTY_TARGETS: Record<Difficulty, number> = { easy: 0.4, medium: 0.4, hard: 0.2 }

export function buildSessionQuestions(input: BuildSessionInput): BuildSessionResult {
  const random = input.random ?? Math.random
  const masteryMap = new Map(input.masteryByTopic.map((m) => [m.topicId, m]))
  const recentCorrect = new Set(input.recentCorrectQuestionIds)
  const requested = Math.max(1, Math.floor(input.requestedLength))

  let pool = input.questions.filter(
    (q) => !input.topicIds || input.topicIds.length === 0 || input.topicIds.includes(q.topicId),
  )
  const found = pool.length

  // Topic-priority order within every bucket: weakest / least-data first.
  const byTopicPriority = (a: BuilderQuestion, b: BuilderQuestion) =>
    topicPriority(masteryMap.get(a.topicId)) - topicPriority(masteryMap.get(b.topicId))

  const fresh = pool.filter((q) => !recentCorrect.has(q.id))
  const stale = pool.filter((q) => recentCorrect.has(q.id))
  // Prefer fresh questions; recently-correct ones only fill a shortfall.
  pool = [...fresh, ...stale]
  void byTopicPriority

  const buckets: Record<Difficulty, BuilderQuestion[]> = {
    easy: shuffle(pool.filter((q) => q.difficulty === 'easy'), random).sort(byTopicPriority),
    medium: shuffle(pool.filter((q) => q.difficulty === 'medium'), random).sort(byTopicPriority),
    hard: shuffle(pool.filter((q) => q.difficulty === 'hard'), random).sort(byTopicPriority),
  }

  const take = Math.min(requested, pool.length)
  const targets: Record<Difficulty, number> = {
    easy: Math.round(take * DIFFICULTY_TARGETS.easy),
    medium: Math.round(take * DIFFICULTY_TARGETS.medium),
    hard: take - Math.round(take * DIFFICULTY_TARGETS.easy) - Math.round(take * DIFFICULTY_TARGETS.medium),
  }
  // Rounding can make the hard target negative for tiny sessions; clamp.
  if (targets.hard < 0) {
    targets.medium += targets.hard
    targets.hard = 0
  }

  const picked: BuilderQuestion[] = []
  const pickFrom = (difficulty: Difficulty, count: number) => {
    const bucket = buckets[difficulty]
    while (count > 0 && bucket.length > 0) {
      const q = bucket.shift()
      if (q) picked.push(q)
      count--
    }
  }
  // Selection order within every bucket: fresh questions first,
  // then important questions, then weakest / least-data topics.
  // The comparator is shared by the bucket fill and the shortfall
  // fill so both agree; when no question is flagged important it
  // reduces to the previous fresh + topic-priority order.
  const compareForSelection = (a: BuilderQuestion, b: BuilderQuestion): number => {
    const freshDiff = Number(recentCorrect.has(a.id)) - Number(recentCorrect.has(b.id))
    if (freshDiff !== 0) return freshDiff
    const importantDiff = Number(b.isImportant ?? false) - Number(a.isImportant ?? false)
    if (importantDiff !== 0) return importantDiff
    return byTopicPriority(a, b)
  }
  for (const d of ['easy', 'medium', 'hard'] as Difficulty[]) {
    buckets[d].sort(compareForSelection)
  }
  pickFrom('easy', targets.easy)
  pickFrom('medium', targets.medium)
  pickFrom('hard', targets.hard)
  // Fill any shortfall from whatever remains, in selection order.
  const remaining = [...buckets.easy, ...buckets.medium, ...buckets.hard].sort(compareForSelection)
  while (picked.length < take && remaining.length > 0) {
    const q = remaining.shift()
    if (q) picked.push(q)
  }

  const questionIds = picked.slice(0, take).map((q) => q.id)
  return {
    questionIds,
    found,
    requested,
    ...(found < requested
      ? { shortfallMessage: `Only ${found} question${found === 1 ? '' : 's'} found for this selection — using all of them.` }
      : {}),
  }
}
