import { describe, expect, it } from 'vitest'
import { auditContext, auditContextOption, auditIp } from '../src/lib/audit'

/**
 * Audit actor/IP resolution (Sprint 4): REST writes carry req.user;
 * Local API writes from app routes carry the session user through
 * the `context` option; seed/system writes carry neither and stay
 * NULL honestly.
 */

const headers = (forwarded: string | null) => ({
  get: (name: string) => (name === 'x-forwarded-for' ? forwarded : null),
})

describe('auditContext', () => {
  it('prefers req.user over context', () => {
    const ctx = auditContext({
      user: { id: 42, role: 'superAdmin' },
      headers: headers('203.0.113.1, 10.0.0.1'),
      context: { auditActorId: 'other', auditActorRole: 'orgAdmin', auditIp: '198.51.100.9' },
    })
    expect(ctx).toEqual({ actorId: '42', actorRole: 'superAdmin', ip: '203.0.113.1' })
  })

  it('falls back to context when there is no session user', () => {
    const ctx = auditContext({
      user: null,
      headers: headers(null),
      context: { auditActorId: 'user-7', auditActorRole: 'orgAdmin', auditIp: '198.51.100.9' },
    })
    expect(ctx).toEqual({ actorId: 'user-7', actorRole: 'orgAdmin', ip: '198.51.100.9' })
  })

  it('falls back to the forwarded header for IP even with context actor', () => {
    const ctx = auditContext({
      user: null,
      headers: headers('203.0.113.1'),
      context: { auditActorId: 'user-7', auditActorRole: 'orgAdmin', auditIp: '198.51.100.9' },
    })
    expect(ctx.ip).toBe('203.0.113.1')
  })

  it('returns nulls when neither session nor context provides values', () => {
    expect(auditContext({ user: null, headers: headers(null), context: {} })).toEqual({
      actorId: null,
      actorRole: null,
      ip: null,
    })
    expect(auditContext({})).toEqual({ actorId: null, actorRole: null, ip: null })
  })

  it('ignores non-string context values', () => {
    const ctx = auditContext({
      context: { auditActorId: 123, auditActorRole: 456, auditIp: true },
    } as never)
    expect(ctx).toEqual({ actorId: null, actorRole: null, ip: null })
  })
})

describe('auditContextOption', () => {
  it('builds the context option a route spreads into a payload write', () => {
    const opt = auditContextOption({ id: 'user-7', role: 'orgAdmin' }, headers('203.0.113.1, 10.0.0.1'))
    expect(opt).toEqual({
      context: { auditActorId: 'user-7', auditActorRole: 'orgAdmin', auditIp: '203.0.113.1' },
    })
    // Round-trip: the hook-side reader recovers the same values.
    expect(auditContext({ user: null, headers: headers(null), context: opt.context })).toEqual({
      actorId: 'user-7',
      actorRole: 'orgAdmin',
      ip: '203.0.113.1',
    })
  })

  it('yields nulls for anonymous/system callers', () => {
    expect(auditContextOption(null, headers(null))).toEqual({
      context: { auditActorId: null, auditActorRole: null, auditIp: null },
    })
  })
})

describe('auditIp', () => {
  it('takes the first forwarded entry', () => {
    expect(auditIp({ headers: headers('203.0.113.1, 10.0.0.1') })).toBe('203.0.113.1')
    expect(auditIp({})).toBe(null)
  })
})
