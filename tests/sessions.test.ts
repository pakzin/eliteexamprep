import { describe, expect, it } from 'vitest'
import { normalizeQuestionImages, publicSessionQuestion, toRelativeMediaUrl } from '../src/lib/sessions'

describe('publicSessionQuestion importance projection', () => {
  const base: Record<string, unknown> = {
    id: 'q1',
    slug: 'q1',
    text: 'Find x.',
    answerType: 'numeric',
    options: [],
    hints: [],
    marks: 2,
    difficulty: 'easy',
    commandWord: 'find',
    skills: [],
    estimatedMinutes: 2,
    topic: 't1',
    subject: 's1',
    images: [],
    correctAnswer: '3',
    workedSolution: 'Because.',
    parts: [],
  }
  it('carries the importance marker and never the pastPaper link', () => {
    const projected = publicSessionQuestion(
      { ...base, isImportant: true, yearsSeen: 4, timesSeen: 6, importanceScore: 4, pastPaper: 'pp1' },
      { timed: false },
    )
    expect(projected.importance.label).toBe('most-important')
    expect(projected.importance.yearsSeen).toBe(4)
    expect(projected.pastPaper).toBeUndefined()
    expect(projected.correctAnswer).toBeUndefined()
  })
  it('labels a signal-only question "Frequently asked"', () => {
    const projected = publicSessionQuestion(
      { ...base, isImportant: false, yearsSeen: 3, timesSeen: 3, importanceScore: 3 },
      { timed: false },
    )
    expect(projected.importance.label).toBe('frequently-asked')
    expect(projected.importance.signalOnly).toBe(true)
  })
  it('adds no marker for an unflagged, rarely-seen question', () => {
    const projected = publicSessionQuestion({ ...base, isImportant: false, yearsSeen: 1, timesSeen: 1 }, { timed: false })
    expect(projected.importance.label).toBeNull()
    expect(projected.importance.important).toBe(false)
  })
})

describe('normalizeQuestionImages', () => {
  it('prefers the Cloudinary secure URL and keeps alt text', () => {
    expect(
      normalizeQuestionImages([
        { cloudinarySecureUrl: 'https://res.cloudinary.com/demo/image/upload/diagram.png', url: '/api/media/file/x.png', alt: 'Triangle diagram' },
      ]),
    ).toEqual([{ url: 'https://res.cloudinary.com/demo/image/upload/diagram.png', alt: 'Triangle diagram' }])
  })

  it('falls back to the local media URL', () => {
    expect(normalizeQuestionImages([{ url: '/api/media/file/diagram.png', alt: '' }])).toEqual([
      { url: '/api/media/file/diagram.png', alt: '' },
    ])
  })

  it('drops entries without a URL and non-object entries', () => {
    expect(normalizeQuestionImages([{ alt: 'no url' }, null, 'x', { url: '' }, { url: '/ok.png' }])).toEqual([
      { url: '/ok.png', alt: '' },
    ])
  })

  it('returns [] for missing or non-array input', () => {
    expect(normalizeQuestionImages(undefined)).toEqual([])
    expect(normalizeQuestionImages(null)).toEqual([])
    expect(normalizeQuestionImages('x')).toEqual([])
  })

  it('passes through already-flattened { url, alt } shapes', () => {
    expect(normalizeQuestionImages([{ url: 'https://example.com/a.png', alt: 'A' }])).toEqual([
      { url: 'https://example.com/a.png', alt: 'A' },
    ])
  })

  it('converts absolute same-app media URLs to relative paths (next/image rejects absolute localhost URLs)', () => {
    expect(
      normalizeQuestionImages([{ url: 'http://localhost:3000/api/media/file/diagram.png', alt: 'Diagram' }]),
    ).toEqual([{ url: '/api/media/file/diagram.png', alt: 'Diagram' }])
    expect(
      normalizeQuestionImages([
        { url: 'https://elite-exam-rm2q.vercel.app/api/media/file/diagram.png?x=1', alt: 'Diagram' },
      ]),
    ).toEqual([{ url: '/api/media/file/diagram.png?x=1', alt: 'Diagram' }])
  })

  it('toRelativeMediaUrl leaves Cloudinary and other remote URLs untouched', () => {
    expect(toRelativeMediaUrl('https://res.cloudinary.com/demo/image/upload/d.png')).toBe(
      'https://res.cloudinary.com/demo/image/upload/d.png',
    )
    expect(toRelativeMediaUrl('https://example.com/other.png')).toBe('https://example.com/other.png')
    expect(toRelativeMediaUrl('/api/media/file/d.png')).toBe('/api/media/file/d.png')
  })
})
