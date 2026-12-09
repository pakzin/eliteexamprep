import { describe, expect, it } from 'vitest'
import { secretsEqual } from '../src/lib/secret-compare'

describe('secretsEqual', () => {
  it('accepts the exact secret', () => {
    expect(secretsEqual('correct-horse', 'correct-horse')).toBe(true)
  })

  it('rejects wrong secrets, including near-misses and different lengths', () => {
    expect(secretsEqual('correct-horsf', 'correct-horse')).toBe(false)
    expect(secretsEqual('correct-horse!', 'correct-horse')).toBe(false)
    expect(secretsEqual('correct', 'correct-horse')).toBe(false)
    expect(secretsEqual('', 'correct-horse')).toBe(false)
  })

  it('rejects missing values on either side', () => {
    expect(secretsEqual(null, 'correct-horse')).toBe(false)
    expect(secretsEqual('correct-horse', null)).toBe(false)
    expect(secretsEqual(undefined, undefined)).toBe(false)
    expect(secretsEqual('', '')).toBe(false)
  })
})
