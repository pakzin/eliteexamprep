/**
 * Today-page summaries — pure and unit-tested.
 *
 * Grouping and counting for the student Today dashboard, from data
 * the page already loads. Everything here is derived from real
 * rows: no invented counts, no placeholder streaks. Mastery is
 * averaged per subject from topicPerformance rows only; a subject
 * with no mastery values reports null rather than 0%.
 */

import { masteryLabel, type MasteryLabel } from './mastery'

export interface MasteryPerformanceRow {
  subjectId: string
  subjectName: string
  topicId: string
  mastery: number | null
  attemptCount: number
}

export interface SubjectMasterySummary {
  subjectId: string
  subjectName: string
  topicCount: number
  /** Topics with at least one attempt. */
  attemptedTopicCount: number
  totalAttempts: number
  /** Mean of non-null topic mastery, or null when there is none. */
  averageMastery: number | null
  label: MasteryLabel
  weakestTopicId: string | null
  weakestTopicName: string | null
}

export function summarizeMasteryBySubject(rows: MasteryPerformanceRow[]): SubjectMasterySummary[] {
  const bySubject = new Map<string, MasteryPerformanceRow[]>()
  for (const row of rows) {
    const list = bySubject.get(row.subjectId) ?? []
    list.push(row)
    bySubject.set(row.subjectId, list)
  }

  const summaries: SubjectMasterySummary[] = []
  for (const [subjectId, list] of bySubject) {
    const withMastery = list.filter((r) => r.mastery !== null)
    const averageMastery =
      withMastery.length === 0
        ? null
        : withMastery.reduce((sum, r) => sum + (r.mastery ?? 0), 0) / withMastery.length
    const totalAttempts = list.reduce((sum, r) => sum + r.attemptCount, 0)
    // Weakest = lowest mastery; too-little-data topics sort first,
    // mirroring the practice recommendation's priority.
    const weakest = [...list].sort((a, b) => {
      const ma = a.mastery ?? -1
      const mb = b.mastery ?? -1
      if (ma !== mb) return ma - mb
      return a.attemptCount - b.attemptCount
    })[0]
    // A subject label needs at least one topic with enough data
    // (3+ attempts); totals across topics must not fake it.
    const hasEnoughData = list.some((r) => r.attemptCount >= 3 && r.mastery !== null)
    summaries.push({
      subjectId,
      subjectName: list[0]?.subjectName ?? 'Subject',
      topicCount: list.length,
      attemptedTopicCount: list.filter((r) => r.attemptCount > 0).length,
      totalAttempts,
      averageMastery,
      label: hasEnoughData ? masteryLabel(3, averageMastery) : 'Insufficient data',
      weakestTopicId: weakest ? weakest.topicId : null,
      weakestTopicName: null,
    })
  }

  // Weakest subject first; subjects with no mastery data go last,
  // then alphabetical so the order is stable.
  summaries.sort((a, b) => {
    if (a.averageMastery === null && b.averageMastery === null) return a.subjectName.localeCompare(b.subjectName)
    if (a.averageMastery === null) return 1
    if (b.averageMastery === null) return -1
    if (a.averageMastery !== b.averageMastery) return a.averageMastery - b.averageMastery
    return a.subjectName.localeCompare(b.subjectName)
  })
  return summaries
}

/** Attach topic names to summaries (the page resolves names separately). */
export function withWeakestTopicNames(
  summaries: SubjectMasterySummary[],
  topicNames: Record<string, string>,
): SubjectMasterySummary[] {
  return summaries.map((s) => ({
    ...s,
    weakestTopicName: s.weakestTopicId ? (topicNames[s.weakestTopicId] ?? null) : null,
  }))
}

export interface DatedItem {
  dueAt: string | Date
}

export interface AssignmentSplit<T extends DatedItem> {
  overdue: T[]
  dueSoon: T[]
  upcoming: T[]
}

/** Split dated items into overdue / due within `soonDays` / later. */
export function splitByDueDate<T extends DatedItem>(
  items: T[],
  opts: { now?: Date | string; soonDays?: number } = {},
): AssignmentSplit<T> {
  const now = opts.now ? new Date(opts.now) : new Date()
  const soonMs = (opts.soonDays ?? 3) * 24 * 60 * 60 * 1000
  const overdue: T[] = []
  const dueSoon: T[] = []
  const upcoming: T[] = []
  for (const item of items) {
    const due = new Date(item.dueAt).getTime()
    if (due < now.getTime()) overdue.push(item)
    else if (due - now.getTime() <= soonMs) dueSoon.push(item)
    else upcoming.push(item)
  }
  return { overdue, dueSoon, upcoming }
}

/** True when a due date is upcoming within `soonDays` (not overdue). */
export function isDueSoon(dueAt: string | Date, opts: { now?: Date | string; soonDays?: number } = {}): boolean {
  const now = opts.now ? new Date(opts.now) : new Date()
  const due = new Date(dueAt).getTime()
  return due >= now.getTime() && due - now.getTime() <= (opts.soonDays ?? 3) * 24 * 60 * 60 * 1000
}

/** One friendly hero line from real counts — no numbers invented. */
export function todayHeroLine(opts: {
  dueReviews: number
  overdueCount: number
  dueSoonCount: number
  streak: number
}): string {
  const parts: string[] = []
  if (opts.dueReviews > 0) {
    parts.push(`${opts.dueReviews} review${opts.dueReviews === 1 ? '' : 's'} due`)
  }
  if (opts.overdueCount > 0) {
    parts.push(`${opts.overdueCount} assignment${opts.overdueCount === 1 ? '' : 's'} overdue`)
  } else if (opts.dueSoonCount > 0) {
    parts.push(`${opts.dueSoonCount} assignment${opts.dueSoonCount === 1 ? '' : 's'} due soon`)
  }
  if (parts.length === 0) {
    return opts.streak > 0
      ? `Nothing urgent — and you're on a ${opts.streak}-day streak. Keep it going.`
      : 'Nothing urgent today. A short session is a great place to start.'
  }
  return `${parts.join(' · ')} — here's the fastest way through them.`
}
