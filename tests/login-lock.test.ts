import { describe, expect, it } from 'vitest'
import { LOGIN_LOCK_DEFAULT_MS, loginLockMs } from '../src/lib/login-lock'
import { Users } from '../src/collections/Users'

describe('loginLockMs', () => {
  it('defaults to 15 minutes', () => {
    expect(LOGIN_LOCK_DEFAULT_MS).toBe(15 * 60 * 1000)
    expect(loginLockMs({})).toBe(15 * 60 * 1000)
    expect(loginLockMs({ LOGIN_LOCK_MS: '' })).toBe(15 * 60 * 1000)
  })

  it('honours a valid LOGIN_LOCK_MS override (e2e lock-release proof)', () => {
    expect(loginLockMs({ LOGIN_LOCK_MS: '3000' })).toBe(3000)
  })

  it('falls back to the default for invalid values', () => {
    expect(loginLockMs({ LOGIN_LOCK_MS: 'not-a-number' })).toBe(15 * 60 * 1000)
    expect(loginLockMs({ LOGIN_LOCK_MS: '-5' })).toBe(15 * 60 * 1000)
    expect(loginLockMs({ LOGIN_LOCK_MS: '0' })).toBe(15 * 60 * 1000)
  })

  it('wires the 15-minute default into the users collection auth config', () => {
    const auth = (Users as { auth?: { maxLoginAttempts?: number; lockTime?: number } }).auth
    expect(auth?.maxLoginAttempts).toBe(5)
    expect(auth?.lockTime).toBe(15 * 60 * 1000)
  })
})
