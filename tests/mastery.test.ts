import { describe, expect, it } from 'vitest'
import { calculateMastery, masteryLabel, recencyWeightedAccuracy } from '../src/lib/mastery'

const attempt = (isCorrect: boolean, daysAgo: number) => ({
  isCorrect,
  attemptedAt: new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000),
})

describe('recency-weighted mastery', () => {
  it('weights the newest attempt most (0.9^k)', () => {
    // Same 2-correct / 2-wrong mix, only the order differs: recency
    // moves the weighted accuracy across the 50% boundary.
    const recentCorrect = recencyWeightedAccuracy([
      attempt(true, 0), attempt(true, 1), attempt(false, 2), attempt(false, 3),
    ])
    const recentWrong = recencyWeightedAccuracy([
      attempt(false, 0), attempt(false, 1), attempt(true, 2), attempt(true, 3),
    ])
    expect(recentCorrect).toBeGreaterThan(0.5)
    expect(recentWrong).toBeLessThan(0.5)
    expect(recentCorrect).toBeGreaterThan(recentWrong!)
    // Exact: (1 + 0.9) / (1 + 0.9 + 0.81 + 0.729)
    expect(recentCorrect).toBeCloseTo(1.9 / 3.439, 6)
  })

  it('returns null with no attempts', () => {
    expect(recencyWeightedAccuracy([])).toBeNull()
  })
})

describe('mastery labels', () => {
  it('requires at least 3 attempts', () => {
    expect(masteryLabel(0, null)).toBe('Insufficient data')
    expect(masteryLabel(2, 1)).toBe('Insufficient data')
    expect(calculateMastery([attempt(true, 0), attempt(true, 1)]).label).toBe('Insufficient data')
  })

  it('uses the 50% / 75% boundaries', () => {
    expect(masteryLabel(3, 0.49)).toBe('Weak')
    expect(masteryLabel(3, 0.5)).toBe('Developing')
    expect(masteryLabel(3, 0.74)).toBe('Developing')
    expect(masteryLabel(3, 0.75)).toBe('Secure')
    expect(masteryLabel(10, 1)).toBe('Secure')
  })
})
