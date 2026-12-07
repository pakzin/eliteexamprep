import { describe, expect, it } from 'vitest'
import { grantStatusForOrg, isSessionExpired, timedLimitSeconds } from '../src/lib/access-rules'
import { flagAtRisk } from '../src/lib/at-risk'
import { buildWeeklyDigest } from '../src/lib/digest'
import { markParts } from '../src/lib/marking'
import { checkRateLimit, type RateLimitStore } from '../src/lib/rate-limit'
import { parseSentryDsn } from '../src/lib/monitoring'

function memoryStore(): RateLimitStore {
  const map = new Map<string, { count: number; windowStart: Date }>()
  return {
    async get(key) {
      return map.get(key) ?? null
    },
    async set(key, w) {
      map.set(key, w)
    },
  }
}

describe('rate limiter', () => {
  it('allows up to the limit, then blocks, then resets in a new window', async () => {
    const store = memoryStore()
    const now = new Date('2027-04-05T10:00:00.000Z')
    expect((await checkRateLimit(store, 'k', 2, 60_000, now)).allowed).toBe(true)
    expect((await checkRateLimit(store, 'k', 2, 60_000, now)).allowed).toBe(true)
    const blocked = await checkRateLimit(store, 'k', 2, 60_000, now)
    expect(blocked.allowed).toBe(false)
    expect(blocked.remaining).toBe(0)
    const next = await checkRateLimit(store, 'k', 2, 60_000, new Date(now.getTime() + 61_000))
    expect(next.allowed).toBe(true)
    expect(next.count).toBe(1)
  })

  it('scopes limits per key', async () => {
    const store = memoryStore()
    const now = new Date('2027-04-05T10:00:00.000Z')
    await checkRateLimit(store, 'a', 1, 60_000, now)
    expect((await checkRateLimit(store, 'b', 1, 60_000, now)).allowed).toBe(true)
    expect((await checkRateLimit(store, 'a', 1, 60_000, now)).allowed).toBe(false)
  })
})

describe('grant status and timed sessions', () => {
  const grant = (over: Partial<Record<string, unknown>>) => ({
    organizationId: 'org-1',
    subjectId: 's1',
    seatLimit: 10,
    startDate: '2027-01-01',
    endDate: '2027-12-31',
    isActive: true,
    ...over,
  })
  it('reports live, expired, not-started and none', () => {
    const now = new Date('2027-04-05T10:00:00.000Z')
    expect(grantStatusForOrg([grant({})], 'org-1', now)).toBe('live')
    expect(grantStatusForOrg([grant({ endDate: '2027-01-01' })], 'org-1', now)).toBe('expired')
    expect(grantStatusForOrg([grant({ startDate: '2027-06-01' })], 'org-1', now)).toBe('not-started')
    expect(grantStatusForOrg([], 'org-1', now)).toBe('none')
    expect(grantStatusForOrg([grant({ isActive: false })], 'org-1', now)).toBe('inactive')
  })

  it('computes timed limits at 1.2 minutes per mark', () => {
    expect(timedLimitSeconds(10)).toBe(720)
    expect(timedLimitSeconds(1)).toBe(72)
  })

  it('enforces the timer on the server with 30s grace', () => {
    const started = new Date('2027-04-05T10:00:00.000Z')
    expect(isSessionExpired(started, 600, new Date('2027-04-05T10:10:29.000Z'))).toBe(false)
    expect(isSessionExpired(started, 600, new Date('2027-04-05T10:10:31.000Z'))).toBe(true)
    expect(isSessionExpired(started, null)).toBe(false)
  })
})

describe('at-risk flags', () => {
  const now = new Date('2027-04-05T10:00:00.000Z')
  it('flags inactivity of 7+ days', () => {
    const flags = flagAtRisk({ lastActivityAt: '2027-03-28T10:00:00.000Z', attempts: [], overdueAssignmentCount: 0, now })
    expect(flags.map((f) => f.type)).toContain('inactive')
  })
  it('does not flag recent activity', () => {
    const flags = flagAtRisk({ lastActivityAt: '2027-04-04T10:00:00.000Z', attempts: [], overdueAssignmentCount: 0, now })
    expect(flags).toEqual([])
  })
  it('flags an accuracy drop of 15+ points', () => {
    const attempts = [
      ...Array.from({ length: 10 }, (_, i) => ({ isCorrect: i < 3, attemptedAt: new Date(now.getTime() - i * 3600_000) })),
      ...Array.from({ length: 10 }, (_, i) => ({ isCorrect: true, attemptedAt: new Date(now.getTime() - (11 + i) * 3600_000) })),
    ]
    const flags = flagAtRisk({ lastActivityAt: now, attempts, overdueAssignmentCount: 0, now })
    expect(flags.map((f) => f.type)).toContain('accuracy-drop')
  })
  it('flags 2+ overdue assignments', () => {
    const flags = flagAtRisk({ lastActivityAt: now, attempts: [], overdueAssignmentCount: 2, now })
    expect(flags.map((f) => f.type)).toContain('overdue-assignments')
  })
})

describe('weekly digest builder', () => {
  it('summarises activity, at-risk students and overdue work', () => {
    const d = buildWeeklyDigest({
      orgName: 'Demo Institute',
      weekLabel: 'Week of 5 Apr 2027',
      classes: [
        {
          className: 'Year 11 Maths',
          attempts: 42,
          activeStudents: 2,
          totalStudents: 3,
          atRisk: [{ name: 'Liam Student', flags: ['Inactive for 8 days'] }],
          overdue: [{ assignmentTitle: 'Algebra drill', studentName: 'Liam Student', dueDate: '5 Apr 2027' }],
        },
      ],
    })
    expect(d.subject).toContain('Demo Institute')
    expect(d.text).toContain('42 attempts')
    expect(d.text).toContain('Liam Student')
    expect(d.html).toContain('Algebra drill')
  })
})

describe('multi-part marking', () => {
  it('awards marks per part', () => {
    const r = markParts(
      [
        { answerType: 'numeric', correctAnswer: '3', marks: 2 },
        { answerType: 'mcq', correctAnswer: 'b', marks: 1 },
      ],
      ['3', 'a'],
    )
    expect(r.score).toBe(2)
    expect(r.maxScore).toBe(3)
    expect(r.allCorrect).toBe(false)
    expect(r.perPart[0].isCorrect).toBe(true)
    expect(r.perPart[1].isCorrect).toBe(false)
  })
})

describe('monitoring DSN parsing', () => {
  it('parses a Sentry DSN and rejects junk', () => {
    expect(parseSentryDsn('https://abc123@o0.ingest.sentry.io/456')).toEqual({
      host: 'o0.ingest.sentry.io',
      projectId: '456',
      publicKey: 'abc123',
    })
    expect(parseSentryDsn('not-a-url')).toBeNull()
  })
})
