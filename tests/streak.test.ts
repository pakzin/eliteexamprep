import { describe, expect, it } from 'vitest'
import { currentStreak, dayKey } from '../src/lib/streak'

describe('dayKey', () => {
  it('formats a UTC instant in Asia/Karachi', () => {
    // 22:30 UTC on 5 Apr is 03:30 on 6 Apr in Karachi.
    expect(dayKey('2027-04-05T22:30:00.000Z')).toBe('2027-04-06')
    expect(dayKey('2027-04-05T22:30:00.000Z', 'UTC')).toBe('2027-04-05')
  })
})

describe('currentStreak', () => {
  const now = '2027-04-06T10:00:00.000Z' // 15:00 in Karachi, 6 Apr

  it('is 0 with no activity', () => {
    expect(currentStreak([], { now })).toBe(0)
  })

  it('counts today only as 1', () => {
    expect(currentStreak(['2027-04-06T08:00:00.000Z'], { now })).toBe(1)
  })

  it('counts consecutive days back from today', () => {
    expect(
      currentStreak(
        ['2027-04-06T08:00:00.000Z', '2027-04-05T08:00:00.000Z', '2027-04-04T08:00:00.000Z'],
        { now },
      ),
    ).toBe(3)
  })

  it('stays alive through yesterday when today is empty', () => {
    expect(
      currentStreak(['2027-04-05T08:00:00.000Z', '2027-04-04T08:00:00.000Z'], { now }),
    ).toBe(2)
  })

  it('breaks on a missed day', () => {
    expect(
      currentStreak(['2027-04-06T08:00:00.000Z', '2027-04-03T08:00:00.000Z'], { now }),
    ).toBe(1)
    expect(currentStreak(['2027-04-04T08:00:00.000Z'], { now })).toBe(0)
  })

  it('ignores duplicate activity on the same day and unsorted input', () => {
    expect(
      currentStreak(
        ['2027-04-05T20:00:00.000Z', '2027-04-05T08:00:00.000Z', '2027-04-06T01:00:00.000Z'],
        { now },
      ),
    ).toBe(2)
  })

  it('ignores future-dated activity', () => {
    expect(
      currentStreak(['2027-04-07T08:00:00.000Z', '2027-04-06T08:00:00.000Z'], { now }),
    ).toBe(1)
    expect(currentStreak(['2027-04-07T08:00:00.000Z'], { now })).toBe(0)
  })

  it('respects the timezone boundary', () => {
    // 20:00 UTC on 5 Apr is 01:00 on 6 Apr in Karachi: same Karachi
    // day as "today", so the streak is 1, not split across days.
    expect(currentStreak(['2027-04-05T20:00:00.000Z'], { now })).toBe(1)
    // In UTC the same instant is 5 Apr, a day before "today" (6 Apr
    // UTC) — still alive through yesterday, streak 1 either way here,
    // but a 4 Apr UTC instant is a gap in Karachi terms.
    expect(currentStreak(['2027-04-04T20:00:00.000Z'], { now, timeZone: 'UTC' })).toBe(0)
  })
})
