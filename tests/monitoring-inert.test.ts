import { describe, expect, it, vi } from 'vitest'
import { reportError } from '../src/lib/monitoring'

/**
 * Sentry inertness, re-verified for Sprint 3: with no DSN configured
 * (the state of every environment in this repo — no DSN is set, and
 * none was requested or handled), reporting is a no-op that never
 * touches the network. Sentry itself remains unexercised: no DSN
 * means no event was ever sent to Sentry.
 */
describe('reportError inertness without a DSN', () => {
  it('returns false and never calls fetch when no DSN is configured', async () => {
    const fetchFn = vi.fn()
    const result = await reportError(new Error('boom'), {}, { fetchFn: fetchFn as never, dsn: '' })
    expect(result).toBe(false)
    expect(fetchFn).not.toHaveBeenCalled()
  })

  it('returns false and never calls fetch for an invalid DSN', async () => {
    const fetchFn = vi.fn()
    const result = await reportError(new Error('boom'), {}, { fetchFn: fetchFn as never, dsn: 'not-a-url' })
    expect(result).toBe(false)
    expect(fetchFn).not.toHaveBeenCalled()
  })

  it('reports through the stubbed transport when a valid DSN is supplied', async () => {
    const fetchFn = vi.fn().mockResolvedValue({ ok: true })
    const result = await reportError(new Error('boom'), { route: 'test' }, {
      fetchFn: fetchFn as never,
      dsn: 'https://abc123@o0.ingest.sentry.io/456',
    })
    expect(result).toBe(true)
    expect(fetchFn).toHaveBeenCalledTimes(1)
    const [url, init] = fetchFn.mock.calls[0] as [string, { body: string }]
    expect(url).toContain('o0.ingest.sentry.io/api/456/store/')
    expect(JSON.parse(init.body).message).toBe('boom')
  })

  it('never throws when the transport fails', async () => {
    const fetchFn = vi.fn().mockRejectedValue(new Error('network down'))
    const result = await reportError(new Error('boom'), {}, {
      fetchFn: fetchFn as never,
      dsn: 'https://abc123@o0.ingest.sentry.io/456',
    })
    expect(result).toBe(false)
  })
})
