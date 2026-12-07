import { describe, expect, it } from 'vitest'
import { markAlgebraic, markAnswer, markMcq, markNumeric } from '../src/lib/marking'

describe('numeric marking', () => {
  it('accepts values within tolerance × max(1, |expected|)', () => {
    expect(markNumeric('3.005', 3, 0.01).isCorrect).toBe(true)
    expect(markNumeric('3.04', 3, 0.01).isCorrect).toBe(false)
    // For |expected| < 1 the floor is 1: tolerance × 1.
    expect(markNumeric('0.505', 0.5, 0.01).isCorrect).toBe(true)
    expect(markNumeric('0.52', 0.5, 0.01).isCorrect).toBe(false)
    // Large expected values scale the tolerance.
    expect(markNumeric('1005', 1000, 0.01).isCorrect).toBe(true)
    expect(markNumeric('1015', 1000, 0.01).isCorrect).toBe(false)
  })

  it('accepts arithmetic expressions that evaluate to a number', () => {
    expect(markNumeric('1/2', 0.5, 0.01).isCorrect).toBe(true)
  })

  it('rejects invalid input instead of marking it wrong', () => {
    expect(markNumeric('', 3).invalid).toBeDefined()
    expect(markNumeric('hello', 3).invalid).toBeDefined()
    expect(markNumeric('1/0', 3).invalid).toBeDefined()
  })
})

describe('MCQ marking', () => {
  it('compares option ids', () => {
    expect(markMcq('b', 'b').isCorrect).toBe(true)
    expect(markMcq('a', 'b').isCorrect).toBe(false)
    expect(markMcq('', 'b').invalid).toBeDefined()
  })
})

describe('algebraic marking', () => {
  it('accepts equivalent expressions at pinned sample points', () => {
    expect(markAlgebraic('2*(x+1)', '2*x+2', [0, 1, -1, 2.5, -3]).isCorrect).toBe(true)
    expect(markAlgebraic('(x+1)^2', 'x^2+2*x+1', [0, 1, -1, 2.5, -3]).isCorrect).toBe(true)
  })

  it('rejects non-equivalent expressions', () => {
    expect(markAlgebraic('2*x+1', '2*x+2', [0, 1, -1, 2.5, -3]).isCorrect).toBe(false)
  })

  it('rejects unparsable input', () => {
    expect(markAlgebraic('2**', '2*x', [1, 2, 3, 4, 5]).invalid).toBeDefined()
    expect(markAlgebraic('', '2*x').invalid).toBeDefined()
  })

  it('uses 5 random samples by default and still accepts identities', () => {
    expect(markAlgebraic('x^2 - 1', '(x-1)*(x+1)').isCorrect).toBe(true)
  })

  it('does not treat function names as variables (cos/sin/log answers must mark, not 422)', () => {
    const samples = [0, 1, -1, 2.5, -3]
    expect(markAlgebraic('cos(x)', 'cos(x)', samples)).toEqual({ isCorrect: true })
    expect(markAlgebraic('sin(x)', 'sin(x)', samples).isCorrect).toBe(true)
    expect(markAlgebraic('2*cos(x)', '2*cos(x)', samples).isCorrect).toBe(true)
    const wrong = markAlgebraic('1', 'cos(x)', samples)
    expect(wrong.isCorrect).toBe(false)
    expect(wrong.invalid).toBeUndefined()
    expect(markAlgebraic('cos(x)', 'sin(x)', samples).isCorrect).toBe(false)
  })
})

describe('markAnswer dispatch', () => {
  it('dispatches by answerType', () => {
    expect(markAnswer({ answerType: 'numeric', correctAnswer: '3', tolerance: 0.01 }, '3').isCorrect).toBe(true)
    expect(markAnswer({ answerType: 'mcq', correctAnswer: 'c' }, 'c').isCorrect).toBe(true)
    expect(markAnswer({ answerType: 'algebraic', correctAnswer: '2*x+2' }, '2*(x+1)').isCorrect).toBe(true)
  })
})
