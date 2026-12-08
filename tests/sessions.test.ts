import { describe, expect, it } from 'vitest'
import { normalizeQuestionImages, toRelativeMediaUrl } from '../src/lib/sessions'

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
