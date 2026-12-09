import { describe, expect, it } from 'vitest'
import { buildLibraryWhere } from '../src/lib/library'

const GRANTED = ['topic-algebra', 'topic-calculus']

describe('buildLibraryWhere (library grant-scope guard)', () => {
  it('scopes to granted topics when no filter is given', () => {
    expect(buildLibraryWhere(GRANTED, {})).toEqual({
      isActive: { equals: true },
      topic: { in: GRANTED },
    })
  })

  it('ignores a topic filter outside the grant scope instead of applying it', () => {
    // A hand-crafted ?topic=<ungranted> must not replace the
    // grant-scoped clause (Phase 5 API-route guard, page-level twin).
    const where = buildLibraryWhere(GRANTED, { topic: 'topic-secret-ungranted' })
    expect(where?.topic).toEqual({ in: GRANTED })
  })

  it('narrows to a granted topic filter', () => {
    const where = buildLibraryWhere(GRANTED, { topic: 'topic-calculus' })
    expect(where?.topic).toEqual({ equals: 'topic-calculus' })
  })

  it('returns null when the student has no granted topics', () => {
    expect(buildLibraryWhere([], { topic: 'topic-algebra' })).toBeNull()
    expect(buildLibraryWhere([], {})).toBeNull()
  })

  it('applies the remaining filters without touching the topic clause', () => {
    const where = buildLibraryWhere(GRANTED, {
      topic: 'topic-secret-ungranted',
      difficulty: 'hard',
      year: '2024',
      board: 'board-1',
      q: '  quadratic  ',
    })
    expect(where).toEqual({
      isActive: { equals: true },
      topic: { in: GRANTED },
      difficulty: { equals: 'hard' },
      year: { equals: 2024 },
      board: { equals: 'board-1' },
      text: { contains: 'quadratic' },
    })
  })

  it('omits the text clause for a blank search', () => {
    const where = buildLibraryWhere(GRANTED, { q: '   ' })
    expect(where).not.toHaveProperty('text')
  })
})
