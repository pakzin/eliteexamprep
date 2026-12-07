import { describe, expect, it, vi } from 'vitest'
import { hintLeaksAnswer, requestAiHint, validateAiHint } from '../src/lib/ai-gateway'

describe('AI hint validation', () => {
  it('accepts a clean hint', () => {
    expect(validateAiHint({ hint: 'Try moving the constant to the other side first.' }, '3')).toEqual({
      hint: 'Try moving the constant to the other side first.',
    })
  })
  it('rejects hints over 500 characters', () => {
    expect(validateAiHint({ hint: 'x'.repeat(501) }, '3').error).toBeTruthy()
  })
  it('rejects a hint that leaks a numeric answer', () => {
    expect(hintLeaksAnswer('The answer is 42, just write it down.', '42')).toBe(true)
    expect(validateAiHint({ hint: 'The answer is 42.' }, '42').error).toContain('withheld')
  })
  it('does not reject ordinary letters in MCQ hints', () => {
    expect(hintLeaksAnswer('Think about the power rule for x cubed.', 'b')).toBe(false)
    expect(hintLeaksAnswer('The answer is option b.', 'b')).toBe(true)
  })
  it('rejects malformed responses', () => {
    expect(validateAiHint({}, '3').error).toBeTruthy()
    expect(validateAiHint({ hint: '' }, '3').error).toBeTruthy()
  })
})

describe('AI gateway request', () => {
  it('returns an error with no API key and never calls the provider', async () => {
    const fetchFn = vi.fn()
    const res = await requestAiHint({
      questionText: 'Solve x + 2 = 5.',
      studentAnswer: '2',
      correctAnswer: '3',
      type: 'hint',
      apiKey: '',
      deps: { fetchFn: fetchFn as never },
    })
    expect(res.error).toContain('not configured')
    expect(fetchFn).not.toHaveBeenCalled()
  })

  it('validates a mocked provider response and logs tokens/latency', async () => {
    const onLog = vi.fn()
    const fetchFn = vi.fn(async () =>
      new Response(
        JSON.stringify({
          choices: [{ message: { content: 'Subtract 2 from both sides.' } }],
          usage: { total_tokens: 42 },
        }),
        { status: 200 },
      ),
    )
    const res = await requestAiHint({
      questionText: 'Solve x + 2 = 5.',
      studentAnswer: '2',
      correctAnswer: '3',
      type: 'hint',
      apiKey: 'test-key',
      deps: { fetchFn: fetchFn as never, onLog },
    })
    expect(res.hint).toBe('Subtract 2 from both sides.')
    expect(onLog).toHaveBeenCalledOnce()
    expect(onLog.mock.calls[0][0].tokens).toBe(42)
  })

  it('withholds a mocked response that leaks the answer', async () => {
    const fetchFn = vi.fn(async () =>
      new Response(JSON.stringify({ choices: [{ message: { content: 'The answer is 3.' } }] }), { status: 200 }),
    )
    const res = await requestAiHint({
      questionText: 'Solve x + 2 = 5.',
      studentAnswer: '2',
      correctAnswer: '3',
      type: 'hint',
      apiKey: 'test-key',
      deps: { fetchFn: fetchFn as never },
    })
    expect(res.hint).toBeUndefined()
    expect(res.error).toContain('withheld')
  })
})
