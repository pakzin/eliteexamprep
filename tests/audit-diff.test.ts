import { describe, expect, it } from 'vitest'
import { auditDiff } from '../src/components/portal/audit-diff'

describe('auditDiff', () => {
  it('returns empty when both sides are null', () => {
    expect(auditDiff(null, null).kind).toBe('empty')
    expect(auditDiff(undefined, undefined).kind).toBe('empty')
  })

  it('diffs a created row (null before) without indexing null', () => {
    // Regression: this shape (every invite.sent row) crashed DiffCell
    // with "Cannot read properties of null (reading 'role')".
    const diff = auditDiff(null, { email: 'a@example.com', role: 'student' })
    expect(diff.kind).toBe('keys')
    expect(diff.lines).toEqual([
      { key: 'email', before: '—', after: 'a@example.com' },
      { key: 'role', before: '—', after: 'student' },
    ])
  })

  it('diffs a deleted row (null after) without indexing null', () => {
    const diff = auditDiff({ email: 'a@example.com', role: 'student' }, null)
    expect(diff.kind).toBe('keys')
    expect(diff.lines[0]).toEqual({ key: 'email', before: 'a@example.com', after: '—' })
  })

  it('lists only changed keys, in first-seen order', () => {
    const diff = auditDiff(
      { role: 'student', status: 'active', name: 'Sara' },
      { role: 'teacher', status: 'active', name: 'Sara' },
    )
    expect(diff.lines).toEqual([{ key: 'role', before: 'student', after: 'teacher' }])
  })

  it('renders scalar sides as a single before → after pair', () => {
    const diff = auditDiff('draft', 'published')
    expect(diff.kind).toBe('scalar')
    expect(diff.scalarBefore).toBe('draft')
    expect(diff.scalarAfter).toBe('published')
  })

  it('renders arrays as scalars, not key diffs', () => {
    expect(auditDiff([1, 2], [1, 3]).kind).toBe('scalar')
  })

  it('caps long diffs and reports the hidden count', () => {
    const before: Record<string, number> = {}
    const after: Record<string, number> = {}
    for (let i = 0; i < 15; i++) {
      before[`f${i}`] = 0
      after[`f${i}`] = 1
    }
    const diff = auditDiff(before, after, 10)
    expect(diff.lines).toHaveLength(10)
    expect(diff.hiddenCount).toBe(5)
  })

  it('truncates very long values', () => {
    const diff = auditDiff(null, { blob: 'x'.repeat(500) })
    expect(diff.lines[0].after.endsWith('…')).toBe(true)
    expect(diff.lines[0].after.length).toBeLessThan(250)
  })
})
