import { describe, expect, it } from 'vitest'
import {
  membersOfClass,
  weakestTopic,
} from '../src/components/portal/weakest-topic'
import type { PortalStudentReport } from '../src/lib/portal-report'

type Cell = PortalStudentReport['perTopic'][number]

function cell(
  topicId: string,
  topicName: string,
  mastery: number | null,
  attemptCount: number,
  subjectName = 'A-Level Mathematics',
): Cell {
  return {
    topicId,
    topicName,
    subjectName,
    mastery,
    attemptCount,
    label: mastery === null || attemptCount < 3 ? 'Insufficient data' : 'Weak',
  }
}

function report(
  id: string,
  classNames: string[],
  classIds: string[],
  perTopic: Cell[],
): PortalStudentReport {
  return {
    id,
    name: `Student ${id}`,
    email: `${id}@example.com`,
    status: 'active',
    classes: classNames,
    classIds,
    attempts: 0,
    accuracy: null,
    lastActivityAt: null,
    perTopic,
    flags: [],
    assignments: [],
  }
}

describe('membersOfClass', () => {
  it('matches by class id, not by class name', () => {
    // Regression: two classes share the name "Year 11 Maths" but
    // have different ids and different memberships. Matching on
    // the name would merge them; matching on the id must not.
    const classA = 'class-a-id'
    const classB = 'class-b-id'
    const students = [
      report('s1', ['Year 11 Maths'], [classA], []),
      report('s2', ['Year 11 Maths'], [classB], []),
      report('s3', ['Year 11 Maths'], [classA, classB], []),
    ]
    expect(membersOfClass(students, classA).map((s) => s.id)).toEqual(['s1', 's3'])
    expect(membersOfClass(students, classB).map((s) => s.id)).toEqual(['s2', 's3'])
    expect(membersOfClass(students, 'no-such-class')).toEqual([])
  })
})

describe('weakestTopic', () => {
  it('reports each same-name class its own weakest topic', () => {
    const classA = 'class-a-id'
    const classB = 'class-b-id'
    const students = [
      // Class A: weak in Algebra (0.2), strong in Geometry (0.9).
      report('s1', ['Year 11 Maths'], [classA], [
        cell('algebra', 'Algebra', 0.2, 4),
        cell('geometry', 'Geometry', 0.9, 4),
      ]),
      // Class B: strong in Algebra (0.9), weak in Geometry (0.2).
      report('s2', ['Year 11 Maths'], [classB], [
        cell('algebra', 'Algebra', 0.9, 4),
        cell('geometry', 'Geometry', 0.2, 4),
      ]),
    ]
    expect(weakestTopic(membersOfClass(students, classA))?.topicName).toBe('Algebra')
    expect(weakestTopic(membersOfClass(students, classB))?.topicName).toBe('Geometry')
  })

  it('ignores topics with fewer than 3 attempts and null mastery', () => {
    const members = [
      report('s1', ['C'], ['c1'], [
        cell('algebra', 'Algebra', 0.1, 2),
        cell('geometry', 'Geometry', null, 5),
        cell('calculus', 'Calculus', 0.6, 3),
      ]),
    ]
    const result = weakestTopic(members)
    expect(result?.topicName).toBe('Calculus')
    expect(result?.averageMastery).toBeCloseTo(0.6)
    expect(result?.studentsWithData).toBe(1)
  })

  it('returns null when no topic has enough data', () => {
    expect(weakestTopic([])).toBeNull()
    expect(
      weakestTopic([report('s1', ['C'], ['c1'], [cell('algebra', 'Algebra', 0.9, 2)])]),
    ).toBeNull()
  })

  it('averages mastery across the students with data', () => {
    const members = [
      report('s1', ['C'], ['c1'], [cell('algebra', 'Algebra', 0.2, 3), cell('geometry', 'Geometry', 0.4, 3)]),
      report('s2', ['C'], ['c1'], [cell('algebra', 'Algebra', 0.8, 3), cell('geometry', 'Geometry', 0.4, 3)]),
    ]
    const result = weakestTopic(members)
    // Algebra averages 0.5, Geometry 0.4 — Geometry is weakest.
    expect(result?.topicName).toBe('Geometry')
    expect(result?.averageMastery).toBeCloseTo(0.4)
    expect(result?.studentsWithData).toBe(2)
  })

  it('breaks ties by more students with data, then by topic name', () => {
    // Equal averages (0.5): the topic with more students wins.
    const moreStudents = [
      report('s1', ['C'], ['c1'], [cell('algebra', 'Algebra', 0.5, 3), cell('geometry', 'Geometry', 0.5, 3)]),
      report('s2', ['C'], ['c1'], [cell('geometry', 'Geometry', 0.5, 3)]),
    ]
    expect(weakestTopic(moreStudents)?.topicName).toBe('Geometry')
    expect(weakestTopic(moreStudents)?.studentsWithData).toBe(2)

    // Equal averages and equal counts: alphabetically first wins.
    const alphabetical = [
      report('s1', ['C'], ['c1'], [cell('geometry', 'Geometry', 0.5, 3), cell('algebra', 'Algebra', 0.5, 3)]),
    ]
    expect(weakestTopic(alphabetical)?.topicName).toBe('Algebra')
  })

  it('groups by topic id, not topic name', () => {
    // Same topic name under two subjects (two topic ids) must stay
    // separate: only the low-mastery one is weakest.
    const members = [
      report('s1', ['C'], ['c1'], [
        cell('algebra-alevel', 'Algebra', 0.9, 3, 'A-Level Mathematics'),
        cell('algebra-igcse', 'Algebra', 0.1, 3, 'IGCSE Mathematics'),
      ]),
    ]
    const result = weakestTopic(members)
    expect(result?.topicName).toBe('Algebra')
    expect(result?.subjectName).toBe('IGCSE Mathematics')
    expect(result?.averageMastery).toBeCloseTo(0.1)
  })
})
