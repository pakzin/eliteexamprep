import { createHash, timingSafeEqual } from 'node:crypto'

/**
 * Constant-time secret comparison (Sprint 4, S9): a plain `===`
 * leaks how many leading characters matched through timing, so
 * bearer-token checks must not use it. Both sides are hashed with
 * SHA-256 first so the compared buffers always have equal length
 * (timingSafeEqual throws on length mismatch) and the comparison
 * time does not depend on the inputs.
 */
export function secretsEqual(
  provided: string | null | undefined,
  expected: string | null | undefined,
): boolean {
  if (!provided || !expected) return false
  const a = createHash('sha256').update(provided).digest()
  const b = createHash('sha256').update(expected).digest()
  return timingSafeEqual(a, b)
}
