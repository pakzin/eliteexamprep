import type { PortalStudentReport } from '../../lib/portal-report'

/**
 * Pure weakest-topic computation for the portal dashboard's
 * "Weakest topic per class" section. Kept dependency-free (a
 * type-only import) so it is unit-testable in isolation — the
 * rendering component imports `@/` aliases and UI primitives
 * that Vitest cannot load. The computation itself is unchanged
 * from the component it was extracted from: the topic with the
 * lowest average mastery across the class's students, counting
 * only students with enough data (3+ attempts, the same
 * threshold mastery itself uses).
 */

/** A class's members, matched by class id — never by class name:
 * duplicate class names in one org must not merge classes. */
export function membersOfClass(
  students: PortalStudentReport[],
  classId: string,
): PortalStudentReport[] {
  return students.filter((s) => s.classIds.includes(classId))
}

export interface WeakestTopicResult {
  topicName: string
  subjectName: string
  averageMastery: number
  studentsWithData: number
}

export function weakestTopic(members: PortalStudentReport[]): WeakestTopicResult | null {
  const byTopic = new Map<string, { topicName: string; subjectName: string; values: number[] }>()
  for (const student of members) {
    for (const cell of student.perTopic) {
      if (cell.attemptCount < 3 || cell.mastery === null) continue
      const key = cell.topicId
      const entry = byTopic.get(key) ?? { topicName: cell.topicName, subjectName: cell.subjectName, values: [] }
      entry.values.push(cell.mastery)
      byTopic.set(key, entry)
    }
  }
  let weakest: WeakestTopicResult | null = null
  for (const entry of byTopic.values()) {
    const averageMastery = entry.values.reduce((sum, v) => sum + v, 0) / entry.values.length
    const candidate = {
      topicName: entry.topicName,
      subjectName: entry.subjectName,
      averageMastery,
      studentsWithData: entry.values.length,
    }
    if (
      !weakest ||
      candidate.averageMastery < weakest.averageMastery ||
      (candidate.averageMastery === weakest.averageMastery &&
        (candidate.studentsWithData > weakest.studentsWithData ||
          (candidate.studentsWithData === weakest.studentsWithData &&
            candidate.topicName.localeCompare(weakest.topicName) < 0)))
    ) {
      weakest = candidate
    }
  }
  return weakest
}
