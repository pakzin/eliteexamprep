import { describe, expect, it } from 'vitest'
import {
  extractCandidatesFromText,
  extractPaperBody,
  extractionFailures,
  summarizeExtraction,
} from '../src/lib/past-paper-extraction'
import { splitOcrIntoQuestions } from '../src/lib/ocr-parser'

const REAL_SHAPE = [
  'This document has 20 pages. Any blank pages are indicated.',
  '[Turn over',
  '*4216415623*',
  '* 0000800000001 * DFD',
  '(cid:44)(cid:1)(cid:1)(cid:1)(cid:9)(cid:1)(cid:1)(cid:2)(cid:44)',
  'Cambridge International AS & A Level',
  'MATHEMATICS 9709/1 1',
  'Paper 1 Pure Mathematics 1 October/November 2025',
  '1 hour 50 minutes',
  'INSTRUCTIONS',
  'Answer all questions.',
  'The total mark for this paper is 75.',
  '© UCLES 2025',
  '',
  '* 0000800000002 *',
  '2',
  '(cid:44)(cid:1)(cid:1)(cid:1)(cid:1)(cid:3)(cid:44)',
  '1 Find the set of values of the constant k for which the quadratic equation',
  '3kx2+(k+8)x+3 = 0',
  'has two distinct real roots. [4]',
  '....................................................................................................................................................................',
  '2 (a) Differentiate f(x) = 3x^2 - 5x + 2 with respect to x. [2]',
  '(b) Hence find the gradient of the curve y = f(x) at x = 2. [2]',
  '[Total: 4]',
  '3 Which of the following is equal to (x^2)^3?',
  'A. x^5',
  'B. x^6',
  'C. x^8',
  'D. 3x^2',
  '[1]',
].join('\n')

describe('extractPaperBody', () => {
  it('strips (cid:), barcode and dot lines and starts at question 1', () => {
    const result = extractPaperBody(REAL_SHAPE)
    expect(result.foundQuestionOne).toBe(true)
    expect(result.body).not.toContain('(cid:')
    expect(result.body).not.toContain('4216415623')
    expect(result.body).not.toMatch(/\.{8,}/)
    expect(result.body.startsWith('1 Find the set of values')).toBe(true)
    expect(result.linesDropped).toBeGreaterThan(0)
    expect(result.preambleChars).toBeGreaterThan(0)
  })
  it('returns the whole text when no numbered question 1 exists', () => {
    const result = extractPaperBody('Solve x + 2 = 5. [2]')
    expect(result.foundQuestionOne).toBe(false)
    expect(result.body).toContain('Solve x + 2 = 5')
  })
  it('keeps bare question numbers after question 1 starts', () => {
    const result = extractPaperBody('1 First question here with enough text to read. [2]\n2\nSecond line of question 2 here. [1]')
    expect(result.body).toContain('\n2\n')
  })
  it('cuts end-of-paper matter (Additional Page / BLANK PAGE notices)', () => {
    const text = [
      '1 First question here with enough text to read. [2]',
      '2 Second question here with enough text to read. [3]',
      'Additional Page',
      'If you use the following lined page to complete the answer(s) to any question(s), the question',
      '1. Write the number here.',
      'BLANK PAGE',
      'Permission to reproduce items where third-party owned material is included.',
    ].join('\n')
    const { drafts } = extractCandidatesFromText(text)
    expect(drafts).toHaveLength(2)
    expect(drafts.map((d) => d.number)).toEqual([1, 2])
  })
  it('still splits later questions when a diagram-only question has no number line', () => {
    // Q7 has no text-layer number (diagram only), so Q8 must
    // still split even though 7 never opened a block.
    const text = [
      '6 Functions f and g are defined by f(x) = x squared. [1]',
      '(a) State the range of f. [1]',
      '(a) Show that the area of the shaded region is 0.614r squared. [2]',
      '8 Find the area of the shaded region. [3]',
    ].join('\n')
    const { drafts } = extractCandidatesFromText(text)
    // The excerpt starts at Q6, so the fallback numbers the first
    // block 1; what matters is that Q8 still splits off as its own
    // draft instead of merging into the Q6 block.
    expect(drafts).toHaveLength(2)
    expect(drafts[0].stem).toContain('Functions f and g')
    expect(drafts[1].number).toBe(8)
    expect(drafts[1].stem).toContain('Find the area of the shaded region')
  })
  it('does not split on a bare number inside an unmarked question', () => {
    // "3 The curve ..." is a continuation (diagram caption style),
    // not question 3: question 2 has no marks yet, so it stays open.
    const text = [
      '1 Find the value of x in this equation here. [2]',
      '2 The diagram shows a curve with equation y = x squared.',
      '3 The curve is translated by 2 units in the x-direction.',
      'Find the new equation of the curve. [3]',
    ].join('\n')
    const { drafts } = extractCandidatesFromText(text)
    expect(drafts).toHaveLength(2)
    expect(drafts[1].stem).toContain('translated by 2 units')
  })
})

describe('extractCandidatesFromText', () => {
  it('parses the real-shape dump into candidates with marks and parts', () => {
    const { drafts } = extractCandidatesFromText(REAL_SHAPE)
    expect(drafts).toHaveLength(3)
    expect(drafts[0].marks).toBe(4)
    expect(drafts[0].commandWord).toBe('find')
    expect(drafts[1].parts).toHaveLength(2)
    expect(drafts[1].marks).toBe(4)
    expect(drafts[2].options).toHaveLength(4)
    expect(drafts[2].marks).toBe(1)
  })
  it('does not change the parser on plain pasted text', () => {
    // The existing parser path is untouched: same input, same drafts.
    const text = '1. Solve x + 2 = 5. [2]\n2. Find x if 2x = 8. [1]'
    expect(extractCandidatesFromText(text).drafts).toEqual(splitOcrIntoQuestions(text))
  })
})

describe('summarizeExtraction / extractionFailures', () => {
  it('summarizes marks, command words, parts and confidence honestly', () => {
    const { drafts } = extractCandidatesFromText(REAL_SHAPE)
    const summary = summarizeExtraction(drafts)
    expect(summary.candidates).toBe(3)
    expect(summary.withMarks).toBe(3)
    expect(summary.withCommandWord).toBeGreaterThanOrEqual(1)
    expect(summary.withParts).toBe(1)
    expect(summary.totalMarks).toBe(9)
    expect(summary.meanConfidence).toBeGreaterThan(0)
    expect(summarizeExtraction([]).candidates).toBe(0)
    expect(summarizeExtraction([]).meanConfidence).toBe(0)
  })
  it('reports failure examples with kinds', () => {
    const { drafts } = extractCandidatesFromText('1 Short. [1]\n2 A much longer question stem that goes on and on about something without any marks at all here')
    const failures = extractionFailures(drafts)
    expect(failures.length).toBeGreaterThan(0)
    expect(failures[0].kind).toBe('short-stem')
    expect(extractionFailures([])).toEqual([])
  })
})
