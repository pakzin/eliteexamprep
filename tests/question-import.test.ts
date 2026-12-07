import { describe, expect, it } from 'vitest'
import { parseCsvQuestions, QUESTION_CSV_TEMPLATE } from '../src/lib/question-import'
import { mapQuestion, type LookupMaps } from '../src/lib/import-mapper'

const lookups: LookupMaps = {
  qualifications: new Map(),
  boards: new Map(),
  subjects: new Map(),
  topics: new Map([['algebra', 'topic-1']]),
  papers: new Map(),
}

describe('CSV question import', () => {
  it('parses the template row, honouring quoted commas', () => {
    const { rows, errors } = parseCsvQuestions(QUESTION_CSV_TEMPLATE)
    expect(errors).toEqual([])
    expect(rows).toHaveLength(1)
    expect(rows[0].slug).toBe('example-question')
    expect(rows[0].text).toBe('Solve $x + 2 = 5$.')
    const { question } = mapQuestion(rows[0], lookups)
    expect(question?.correctAnswer).toBe('3')
    expect(question?.answerType).toBe('numeric')
  })

  it('parses options, skills and hints lists', () => {
    const csv = 'slug,topicSlug,text,answerType,correctAnswer,marks,difficulty,commandWord,skills,estimatedMinutes,hints,workedSolution,options\n' +
      'q1,algebra,Pick one.,mcq,b,1,medium,find,powers;rules,2,Hint one;Hint two,Solution.,a=One;b=Two;c=Three\n'
    const { rows } = parseCsvQuestions(csv)
    expect(rows[0].skills).toEqual(['powers', 'rules'])
    expect(rows[0].options).toEqual([
      { optionId: 'a', label: 'One' },
      { optionId: 'b', label: 'Two' },
      { optionId: 'c', label: 'Three' },
    ])
    const { question } = mapQuestion(rows[0], lookups)
    expect(question?.options).toHaveLength(3)
  })

  it('reports short rows as errors', () => {
    const { rows, errors } = parseCsvQuestions('only,three,cells\n')
    expect(rows).toEqual([])
    expect(errors).toHaveLength(1)
  })
})
