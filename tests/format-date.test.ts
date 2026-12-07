import { describe, expect, it } from 'vitest'
import { formatDate, formatDateTime } from '../src/lib/format-date'

describe('format-date', () => {
  it('formats dates as "5 Apr 2027"', () => {
    expect(formatDate('2027-04-05')).toBe('5 Apr 2027')
    expect(formatDate(new Date('2027-01-01T00:00:00.000Z'))).toBe('1 Jan 2027')
  })

  it('formats date-times as "5 Apr 2027, 17:13"', () => {
    expect(formatDateTime('2027-04-05T17:13:00.000Z')).toBe('5 Apr 2027, 17:13')
  })

  it('never shows the ambiguous numeric format', () => {
    expect(formatDate('2027-04-05')).not.toContain('/')
    expect(formatDateTime('2027-04-05T17:13:00.000Z')).not.toMatch(/^\d+\/\d+\/\d+/)
  })

  it('handles missing or invalid values', () => {
    expect(formatDate(null)).toBe('—')
    expect(formatDateTime('not-a-date')).toBe('—')
  })
})
