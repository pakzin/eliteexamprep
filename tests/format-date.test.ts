import { describe, expect, it } from 'vitest'
import { formatDate, formatDateTime, mondayOfWeek } from '../src/lib/format-date'

describe('format-date', () => {
  it('formats dates as "5 Apr 2027"', () => {
    expect(formatDate('2027-04-05')).toBe('5 Apr 2027')
    expect(formatDate(new Date('2027-01-01T00:00:00.000Z'))).toBe('1 Jan 2027')
  })

  it('formats date-times as "5 Apr 2027, 17:13" in Asia/Karachi by default', () => {
    // 12:13 UTC is 17:13 in Asia/Karachi.
    expect(formatDateTime('2027-04-05T12:13:00.000Z')).toBe('5 Apr 2027, 17:13')
    expect(formatDateTime('2027-04-05T17:13:00.000Z', 'UTC')).toBe('5 Apr 2027, 17:13')
  })

  it('never shows the ambiguous numeric format', () => {
    expect(formatDate('2027-04-05')).not.toContain('/')
    expect(formatDateTime('2027-04-05T17:13:00.000Z')).not.toMatch(/^\d+\/\d+\/\d+/)
  })

  it('handles missing or invalid values', () => {
    expect(formatDate(null)).toBe('—')
    expect(formatDateTime('not-a-date')).toBe('—')
  })

  it('mondayOfWeek returns the Monday of the Asia/Karachi week', () => {
    // A Monday stays itself; a Wednesday maps back to Monday.
    expect(mondayOfWeek('2027-04-05T12:00:00.000Z')).toEqual({ key: '2027-04-05', label: '5 Apr 2027' })
    expect(mondayOfWeek('2027-04-07T12:00:00.000Z')).toEqual({ key: '2027-04-05', label: '5 Apr 2027' })
  })

  it('mondayOfWeek buckets by Karachi time, not UTC', () => {
    // 2027-04-04T20:00Z is Sunday in UTC but Monday 5 Apr 01:00
    // in Karachi — the Karachi week starting 5 Apr, not the UTC
    // week starting 29 Mar (Phase 5 chart-bucket fix).
    expect(mondayOfWeek('2027-04-04T20:00:00.000Z')).toEqual({ key: '2027-04-05', label: '5 Apr 2027' })
    expect(mondayOfWeek('2027-04-04T20:00:00.000Z', 'UTC')).toEqual({ key: '2027-03-29', label: '29 Mar 2027' })
  })

  it('mondayOfWeek handles invalid values', () => {
    expect(mondayOfWeek('not-a-date' as never)).toEqual({ key: '', label: '—' })
  })
})
