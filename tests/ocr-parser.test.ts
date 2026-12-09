import { describe, expect, it } from 'vitest'
import {
  applyMarkSchemeAnswers,
  cleanOcrText,
  detectCommandWord,
  extractMarkSchemeAnswers,
  ocrQuestionsToJson,
  ocrRowsToPaperDocument,
  questionDraftToJson,
  SAMPLE_PAPER_TEXT,
  splitOcrIntoQuestions,
  suggestDifficulty,
  validateOcrJsonRow,
} from '../src/lib/ocr-parser'
import { validateLearningContent } from '../src/lib/learning-content'

describe('cleanOcrText', () => {
  it('drops page furniture and repairs ligatures and hyphen breaks', () => {
    const cleaned = cleanOcrText('Turn over\nﬁnd the differ-\nentiate of x.\nPage 2\n\n\nNext line.')
    expect(cleaned).not.toContain('Turn over')
    expect(cleaned).not.toContain('Page 2')
    expect(cleaned).toContain('find the differentiate of x.')
  })

  it('keeps question numbers and marks markers', () => {
    expect(cleanOcrText('1. Solve x + 2 = 5. [3]')).toBe('1. Solve x + 2 = 5. [3]')
  })
})

describe('splitOcrIntoQuestions', () => {
  it('splits numbered questions and reads [n] marks', () => {
    const drafts = splitOcrIntoQuestions('1. Solve x + 2 = 5. [2]\n2. Find x if 2x = 8. [1]')
    expect(drafts).toHaveLength(2)
    expect(drafts[0].stem).toBe('Solve x + 2 = 5.')
    expect(drafts[0].marks).toBe(2)
    expect(drafts[1].commandWord).toBe('find')
    expect(drafts[1].marks).toBe(1)
  })

  it('accepts Q1. / Question 1 markers and does not split decimals', () => {
    const drafts = splitOcrIntoQuestions(
      'Question 1. The value 2.5 is given. [1]\nQ2. Calculate 3 + 4. [1]',
    )
    expect(drafts).toHaveLength(2)
    expect(drafts[0].stem).toContain('2.5')
    expect(drafts[1].commandWord).toBe('calculate')
  })

  it('splits (a)/(b) parts and sums their marks, honouring [Total: n]', () => {
    const drafts = splitOcrIntoQuestions(
      '1. (a) Differentiate 3x^2. [2]\n(b) Hence find the gradient at x = 2. [2]\n[Total: 4]',
    )
    expect(drafts).toHaveLength(1)
    expect(drafts[0].parts).toHaveLength(2)
    expect(drafts[0].parts[0].text).toContain('Differentiate')
    expect(drafts[0].parts[0].marks).toBe(2)
    expect(drafts[0].marks).toBe(4)
  })

  it('detects MCQ options and keeps them out of the stem', () => {
    const drafts = splitOcrIntoQuestions(
      '1. Which is equal to (x^2)^3?\nA. x^5\nB. x^6\nC. x^8\nD. 3x^2\n[1]',
    )
    expect(drafts).toHaveLength(1)
    expect(drafts[0].options).toHaveLength(4)
    expect(drafts[0].options[1]).toEqual({ optionId: 'b', label: 'x^6' })
    expect(drafts[0].stem).not.toContain('x^5')
  })

  it('flags low confidence when no marks are found', () => {
    const drafts = splitOcrIntoQuestions('1. Solve this equation somehow')
    expect(drafts[0].confidence).toBeLessThan(98)
    expect(drafts[0].confidenceReasons.join(' ')).toContain('marks')
  })

  it('treats unnumbered text as one draft for review', () => {
    const drafts = splitOcrIntoQuestions('Solve x + 2 = 5. [2]')
    expect(drafts).toHaveLength(1)
    expect(drafts[0].number).toBe(1)
  })

  it('parses the bundled sample into three drafts', () => {
    const drafts = splitOcrIntoQuestions(SAMPLE_PAPER_TEXT)
    expect(drafts).toHaveLength(3)
    expect(drafts[1].parts).toHaveLength(2)
    expect(drafts[2].options).toHaveLength(4)
  })
})

describe('detectCommandWord', () => {
  it('finds show that and hence', () => {
    expect(detectCommandWord('Show that (x + 1)^2 = x^2 + 2x + 1.')).toBe('show that')
    expect(detectCommandWord('Hence find the value.')).toBe('hence')
    expect(detectCommandWord('The curve passes through (0, 1).')).toBeUndefined()
  })
})

describe('mark scheme answers', () => {
  it('extracts whole-question and part answers', () => {
    const answers = extractMarkSchemeAnswers('1. 3 [2]\n2(a) 6x - 5\n2(b) 7 [2]\nQ3 B')
    expect(answers.get('1')).toBe('3')
    expect(answers.get('2-a')).toBe('6x - 5')
    expect(answers.get('2-b')).toBe('7')
    expect(answers.get('3')).toBe('B')
  })

  it('applies answers as suggestions on the matching drafts', () => {
    const drafts = splitOcrIntoQuestions('1. Solve x + 2 = 5. [2]\n2. (a) Differentiate 3x^2. [2]\n(b) Find the gradient. [2]')
    const applied = applyMarkSchemeAnswers(drafts, extractMarkSchemeAnswers('1. 3\n2(a) 6x\n2(b) 12'))
    expect(applied[0].suggestedAnswer).toBe('3')
    expect(applied[1].parts[0].suggestedAnswer).toBe('6x')
    expect(applied[1].parts[1].suggestedAnswer).toBe('12')
  })
})

describe('questionDraftToJson', () => {
  it('builds the importer JSON shape with slug, difficulty and minutes', () => {
    const drafts = splitOcrIntoQuestions('1. Find x if 3x - 7 = 11. [2]')
    const json = questionDraftToJson(drafts[0], { slugPrefix: 'alevel-2024-p1', topicSlug: 'algebra' })
    expect(json.slug).toBe('alevel-2024-p1-q1')
    expect(json.topicSlug).toBe('algebra')
    expect(json.marks).toBe(2)
    expect(json.difficulty).toBe('easy')
    expect(json.estimatedMinutes).toBe(2)
    expect(json.commandWord).toBe('find')
    expect(json.correctAnswer).toBe('')
  })

  it('keeps multi-part answers in parts and flags incomplete rows', () => {
    const drafts = splitOcrIntoQuestions('1. (a) Differentiate 3x^2. [2]\n(b) Find the gradient. [2]')
    const [row] = ocrQuestionsToJson(drafts, { slugPrefix: 'p1', topicSlug: 'algebra' })
    expect(row.parts).toHaveLength(2)
    expect(validateOcrJsonRow(row)).toContain('Add the correct answer (from the mark scheme).')
    const fixed = { ...row, correctAnswer: '6x', parts: row.parts!.map((p) => ({ ...p, correctAnswer: '6' })) }
    expect(validateOcrJsonRow(fixed)).toEqual([])
    expect(validateOcrJsonRow({ ...fixed, topicSlug: '' })).toContain('Choose a topic.')
  })

  it('suggests difficulty from marks', () => {
    expect(suggestDifficulty(1)).toBe('easy')
    expect(suggestDifficulty(4)).toBe('medium')
    expect(suggestDifficulty(6)).toBe('hard')
  })
})

describe('ocrRowsToPaperDocument', () => {
  it('builds a valid paper-kind learning-content document', () => {
    const drafts = splitOcrIntoQuestions(SAMPLE_PAPER_TEXT)
    const rows = ocrQuestionsToJson(drafts, { slugPrefix: 'sample-paper', topicSlug: 'algebra' })
    const doc = ocrRowsToPaperDocument(rows, {
      title: 'Sample Paper 1',
      exam: 'A-Level',
      subject: 'Mathematics',
      year: 2024,
    })
    const { content, issues } = validateLearningContent(doc)
    expect(issues).toEqual([])
    expect(content?.kind).toBe('paper')
    expect(doc.questions).toHaveLength(3)
    expect(doc.questions[1].subparts).toHaveLength(2)
    expect(doc.questions[1].marks).toBe(4)
    // Paper documents carry no answer keys.
    expect(JSON.stringify(doc)).not.toContain('correctAnswer')
  })

  it('fails learning-content validation without exam/subject', () => {
    const drafts = splitOcrIntoQuestions('1. Solve x + 2 = 5. [2]')
    const rows = ocrQuestionsToJson(drafts, { slugPrefix: 'p1', topicSlug: 'algebra' })
    const { issues } = validateLearningContent(
      ocrRowsToPaperDocument(rows, { title: 'Paper', exam: '', subject: '', year: 2024 }),
    )
    expect(issues.length).toBeGreaterThan(0)
  })
})
