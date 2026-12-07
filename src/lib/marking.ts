import { evaluate, parse } from 'mathjs'

export type AnswerType = 'numeric' | 'mcq' | 'algebraic'

export interface MarkableQuestion {
  answerType: AnswerType
  /** Expected value: numeric string/number, MCQ option id, or algebraic expression. */
  correctAnswer: string | number
  tolerance?: number | null
  options?: { optionId: string; label?: string }[] | null
}

export interface MarkResult {
  isCorrect: boolean
  /** Set when the response itself is malformed and must be rejected, not merely marked wrong. */
  invalid?: string
}

const isFiniteNumber = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v)

/**
 * Numeric marking (spec §5): correct iff
 *   |value − expected| ≤ tolerance × max(1, |expected|)
 * The response may be a plain number or a simple arithmetic expression
 * (e.g. "1/2"); anything that does not evaluate to a finite number is
 * invalid input and is rejected by the caller.
 */
export function markNumeric(
  response: string,
  expected: string | number,
  tolerance = 0.01,
): MarkResult {
  const trimmed = response.trim()
  if (!trimmed) return { isCorrect: false, invalid: 'Answer is required.' }
  let value: unknown
  try {
    value = evaluate(trimmed)
  } catch {
    return { isCorrect: false, invalid: 'Answer could not be read as a number.' }
  }
  if (!isFiniteNumber(value)) {
    return { isCorrect: false, invalid: 'Answer must be a single finite number.' }
  }
  const expectedNum = Number(expected)
  if (!Number.isFinite(expectedNum)) {
    return { isCorrect: false, invalid: 'This question has no valid expected answer.' }
  }
  const tol = tolerance ?? 0.01
  return {
    isCorrect: Math.abs(value - expectedNum) <= tol * Math.max(1, Math.abs(expectedNum)),
  }
}

export function markMcq(response: string, expectedOptionId: string): MarkResult {
  const trimmed = response.trim()
  if (!trimmed) return { isCorrect: false, invalid: 'Choose an option.' }
  return { isCorrect: trimmed === String(expectedOptionId).trim() }
}

function freeVariables(expression: string): string[] {
  const vars = new Set<string>()
  const node = parse(expression)
  node.traverse((child, _path, parent) => {
    if (child.type === 'SymbolNode') {
      // A function name (the `fn` of a FunctionNode, e.g. `cos` in
      // `cos(x)`) is not a variable: scoping it to a number would
      // make evaluating the expression throw. Only argument symbols
      // are free variables.
      if (parent?.type === 'FunctionNode' && (parent as unknown as { fn?: unknown }).fn === child) return
      const name = (child as unknown as { name: string }).name
      // math.js treats constants as SymbolNodes too in some
      // positions; only keep names that are not built-in constants.
      if (!['e', 'pi', 'tau', 'i', 'true', 'false'].includes(name)) vars.add(name)
    }
  })
  return [...vars]
}

/**
 * Algebraic marking (spec §5): evaluate both expressions at 5 random
 * values with math.js and require agreement within 1e-6 at every sample.
 * `samples` exists so tests (and only tests) can pin the sample points;
 * production callers pass nothing and get 5 fresh random points.
 */
export function markAlgebraic(
  response: string,
  expected: string,
  samples?: number[],
): MarkResult {
  const trimmed = response.trim()
  if (!trimmed) return { isCorrect: false, invalid: 'Answer is required.' }
  let responseNode
  let expectedNode
  try {
    responseNode = parse(trimmed)
    expectedNode = parse(String(expected))
  } catch {
    return { isCorrect: false, invalid: 'Answer could not be read as an algebraic expression.' }
  }
  const variables = [...new Set([...freeVariables(trimmed), ...freeVariables(String(expected))])]
  const points = samples ?? Array.from({ length: 5 }, () => -3 + Math.random() * 6)
  try {
    for (const point of points) {
      const scope: Record<string, number> = {}
      for (const v of variables) scope[v] = point
      const a = responseNode.evaluate(scope)
      const b = expectedNode.evaluate(scope)
      if (!isFiniteNumber(a) || !isFiniteNumber(b)) {
        return { isCorrect: false, invalid: 'Answer does not evaluate to a finite value.' }
      }
      if (Math.abs(a - b) > 1e-6) return { isCorrect: false }
    }
  } catch {
    return { isCorrect: false, invalid: 'Answer could not be evaluated.' }
  }
  return { isCorrect: true }
}

export interface MarkablePart extends MarkableQuestion {
  /** Marks this part is worth. Defaults to 1. */
  marks?: number
}

export interface PartMarkResult extends MarkResult {
  marksAwarded: number
  maxMarks: number
}

/**
 * Multi-part marking: each part is marked independently with the
 * same engine as a single-part question, and marks are awarded per
 * part. A part with malformed input is marked wrong for that part
 * (and reported as invalid) without discarding the other parts.
 */
export function markParts(
  parts: MarkablePart[],
  responses: string[],
): { perPart: PartMarkResult[]; score: number; maxScore: number; allCorrect: boolean } {
  const perPart = parts.map((part, i) => {
    const marked = markAnswer(part, responses[i] ?? '')
    const maxMarks = part.marks ?? 1
    return { ...marked, marksAwarded: marked.isCorrect && !marked.invalid ? maxMarks : 0, maxMarks }
  })
  const score = perPart.reduce((n, p) => n + p.marksAwarded, 0)
  const maxScore = perPart.reduce((n, p) => n + p.maxMarks, 0)
  return { perPart, score, maxScore, allCorrect: perPart.length > 0 && perPart.every((p) => p.isCorrect) }
}

export function markAnswer(
  question: MarkableQuestion,
  response: string,
): MarkResult {
  switch (question.answerType) {
    case 'numeric':
      return markNumeric(response, question.correctAnswer, question.tolerance ?? 0.01)
    case 'mcq':
      return markMcq(response, String(question.correctAnswer))
    case 'algebraic':
      return markAlgebraic(response, String(question.correctAnswer))
    default:
      return { isCorrect: false, invalid: 'Unknown answer type.' }
  }
}
