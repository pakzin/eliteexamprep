import { describe, expect, it } from 'vitest'
import { PracticeSessions } from '../src/collections/Practice'

/**
 * Practice-session field gates (Sprint 4, G2): a student could
 * PATCH their own row via REST and set score/maxScore/answers
 * directly, because the collection update rule allowed any update
 * to their own row with no field-level rules. The session routes
 * write with overrideAccess, so gating these fields to
 * superAdmin-only through REST closes forgery without touching
 * server flows. Read access stays open (summaries/mistake log).
 */

type FieldAccess = {
  create?: (args: never) => boolean
  update?: (args: never) => boolean
  read?: (args: never) => boolean
}

function fieldOf(name: string) {
  const field = (PracticeSessions.fields as { name: string; access?: FieldAccess }[]).find(
    (f) => f.name === name,
  )
  expect(field, `field ${name} exists`).toBeTruthy()
  return field!.access ?? {}
}

const reqOf = (role: string | undefined) =>
  ({ req: { user: role === undefined ? undefined : { role } } }) as never

describe('practiceSessions server-written fields', () => {
  const gatedBoth = ['currentIndex', 'timeLimitSeconds', 'score', 'maxScore', 'answers', 'masteryBefore', 'masteryAfter', 'completedAt']
  it.each(gatedBoth)('%s: students cannot set it on create or update; superAdmin can', (name) => {
    const access = fieldOf(name)
    expect(typeof access.create).toBe('function')
    expect(typeof access.update).toBe('function')
    expect(access.create!(reqOf('student'))).toBe(false)
    expect(access.update!(reqOf('student'))).toBe(false)
    expect(access.create!(reqOf('superAdmin'))).toBe(true)
    expect(access.update!(reqOf('superAdmin'))).toBe(true)
    expect(access.create!(reqOf(undefined))).toBe(false)
  })

  const gatedUpdate = ['student', 'questionIds', 'status', 'startedAt']
  it.each(gatedUpdate)('%s: students cannot change it on update; superAdmin can', (name) => {
    const access = fieldOf(name)
    expect(typeof access.update).toBe('function')
    expect(access.update!(reqOf('student'))).toBe(false)
    expect(access.update!(reqOf('superAdmin'))).toBe(true)
  })

  it('students still read their own scores and answers (no read gate)', () => {
    for (const name of ['score', 'answers', 'maxScore', 'questionIds']) {
      expect(fieldOf(name).read).toBeUndefined()
    }
  })

  it('non-gated input fields stay writable (subject, topics, mode, assignment)', () => {
    for (const name of ['subject', 'topics', 'mode', 'assignment', 'organization']) {
      const access = fieldOf(name)
      expect(access.create).toBeUndefined()
      expect(access.update).toBeUndefined()
    }
  })
})
