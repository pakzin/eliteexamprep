import { describe, expect, it } from 'vitest'
import {
  analyzeStemFrequency,
  DEFAULT_IMPORTANCE_MIN_YEARS,
  importanceLabelText,
  isSignalImportant,
  normalizeStem,
  resolveImportanceDisplay,
} from '../src/lib/question-importance'

describe('normalizeStem', () => {
  it('groups the same wording with different numbers and variables', () => {
    expect(normalizeStem('Find the value of x when 3x + 7 = 22.')).toBe(
      normalizeStem('Find the value of y when 5y + 2 = 31.'),
    )
    expect(normalizeStem('Find the value of x when 3x + 7 = 22.')).toContain('#')
  })
  it('keeps genuinely different stems apart', () => {
    expect(normalizeStem('Differentiate f(x) = 3x squared with respect to x.')).not.toBe(
      normalizeStem('Integrate f(x) = 3x squared with respect to x.'),
    )
  })
  it('drops LaTeX delimiters and case, and rejects stems too short to group', () => {
    expect(normalizeStem('Solve $x+2=5$.')).toBe(normalizeStem('SOLVE x + 2 = 5'))
    expect(normalizeStem('Hi.')).toBe('')
    expect(normalizeStem('')).toBe('')
  })
})

describe('analyzeStemFrequency', () => {
  it('counts distinct years, not repeat appearances in one year', () => {
    const stem = 'Find the set of values of k for which the quadratic equation has two distinct real roots'
    const analysis = analyzeStemFrequency([
      { stem, year: 2024, paperKey: '9709-2024-may-june-qp-1-1' },
      { stem, year: 2024, paperKey: '9709-2024-oct-nov-qp-1-1' },
      { stem, year: 2025, paperKey: '9709-2025-may-june-qp-1-1' },
      { stem, year: 2026, paperKey: '9709-2026-may-june-qp-1-1' },
    ])
    expect(analysis.stems).toHaveLength(1)
    expect(analysis.stems[0].yearsSeen).toBe(3)
    expect(analysis.stems[0].timesSeen).toBe(4)
    expect(analysis.stems[0].importanceScore).toBe(3)
    expect(analysis.stems[0].signalImportant).toBe(true)
  })
  it('counts the same stem twice in one paper only once', () => {
    const stem = 'Solve the equation giving your answers to three significant figures in each case'
    const analysis = analyzeStemFrequency([
      { stem, year: 2025, paperKey: '9709-2025-may-june-qp-1-1' },
      { stem, year: 2025, paperKey: '9709-2025-may-june-qp-1-1' },
    ])
    expect(analysis.stems[0].timesSeen).toBe(1)
    expect(analysis.stems[0].signalImportant).toBe(false)
  })
  it('parameterizes the threshold and counts skipped short stems', () => {
    const stem = 'Find the gradient of the curve at the given point on the curve'
    const occ = [
      { stem, year: 2024, paperKey: 'a' },
      { stem, year: 2025, paperKey: 'b' },
    ]
    expect(analyzeStemFrequency(occ).stems[0].signalImportant).toBe(false)
    expect(analyzeStemFrequency(occ, { minYears: 2 }).stems[0].signalImportant).toBe(true)
    const withShort = analyzeStemFrequency([...occ, { stem: 'Hi.', year: 2025, paperKey: 'c' }])
    expect(withShort.skippedShort).toBe(1)
    expect(withShort.totalOccurrences).toBe(3)
  })
  it('sorts most-seen-years first', () => {
    const a = 'Differentiate the function with respect to x and find the stationary value of the function'
    const b = 'Expand the brackets and simplify the resulting expression fully in each case here'
    const analysis = analyzeStemFrequency([
      { stem: a, year: 2024, paperKey: 'a1' },
      { stem: b, year: 2024, paperKey: 'b1' },
      { stem: b, year: 2025, paperKey: 'b2' },
      { stem: b, year: 2026, paperKey: 'b3' },
    ])
    expect(analysis.stems[0].normalizedStem).toBe(normalizeStem(b))
  })
  it('groups real 9709-style stems with different constants (spike sample shapes)', () => {
    // Stem shapes copied from the 9709 Oct/Nov 2025 Paper 1 dump
    // (see the extraction spike report): same family, new constants.
    const analysis = analyzeStemFrequency([
      { stem: 'Find the set of values of the constant k for which the quadratic equation 3kx squared plus k plus 8 x plus 3 equals 0 has two distinct real roots', year: 2025, paperKey: '9709-2025-oct-nov-qp-1-1' },
      { stem: 'Find the set of values of the constant k for which the quadratic equation 2kx squared plus k plus 5 x plus 4 equals 0 has two distinct real roots', year: 2024, paperKey: '9709-2024-may-june-qp-1-1' },
      { stem: 'Find the set of values of the constant k for which the quadratic equation 5kx squared plus k plus 3 x plus 2 equals 0 has two distinct real roots', year: 2023, paperKey: '9709-2023-may-june-qp-1-1' },
    ])
    expect(analysis.stems).toHaveLength(1)
    expect(analysis.stems[0].yearsSeen).toBe(3)
  })
})

describe('resolveImportanceDisplay', () => {
  it('defaults to the 3-year threshold', () => {
    expect(DEFAULT_IMPORTANCE_MIN_YEARS).toBe(3)
    expect(isSignalImportant({ yearsSeen: 2 })).toBe(false)
    expect(isSignalImportant({ yearsSeen: 3 })).toBe(true)
    expect(isSignalImportant({ importanceScore: 4 })).toBe(true)
    expect(isSignalImportant({})).toBe(false)
  })
  it('labels the human flag "Most important" and the signal alone "Frequently asked"', () => {
    expect(resolveImportanceDisplay({ isImportant: true, yearsSeen: 1 }).label).toBe('most-important')
    expect(resolveImportanceDisplay({ isImportant: true, yearsSeen: 1 }).humanConfirmed).toBe(true)
    const signal = resolveImportanceDisplay({ isImportant: false, yearsSeen: 4, timesSeen: 6 })
    expect(signal.label).toBe('frequently-asked')
    expect(signal.signalOnly).toBe(true)
    expect(resolveImportanceDisplay({ isImportant: false, yearsSeen: 1 }).label).toBe(null)
    expect(resolveImportanceDisplay({}).important).toBe(false)
    expect(importanceLabelText('most-important')).toBe('Most important')
    expect(importanceLabelText('frequently-asked')).toBe('Frequently asked')
    expect(importanceLabelText(null)).toBe(null)
  })
  it('the human flag wins the wording even when the signal is also on', () => {
    const display = resolveImportanceDisplay({ isImportant: true, yearsSeen: 5, timesSeen: 7 })
    expect(display.label).toBe('most-important')
    expect(display.signalOnly).toBe(false)
    expect(display.important).toBe(true)
  })
})
