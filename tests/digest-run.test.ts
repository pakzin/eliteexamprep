import { describe, expect, it, vi } from 'vitest'
import { runOrgDigests } from '../src/lib/digest-run'

describe('runOrgDigests (weekly-digest isolation)', () => {
  it('continues past a failing org and records digestsFailed', async () => {
    const orgs = [{ name: 'Org A' }, { name: 'Org B (broken)' }, { name: 'Org C' }]
    const onError = vi.fn()
    const summary = await runOrgDigests(
      orgs,
      async (org) => {
        if (org.name.includes('broken')) throw new Error('report load failed')
        return { recipients: 2, sent: true }
      },
      onError,
    )
    expect(summary.digestsSent).toBe(2)
    expect(summary.digestsFailed).toBe(1)
    expect(summary.digestsSkippedNoEmail).toBe(0)
    expect(summary.orgs).toEqual([
      { org: 'Org A', recipients: 2, sent: true },
      { org: 'Org B (broken)', recipients: 0, sent: false },
      { org: 'Org C', recipients: 2, sent: true },
    ])
    expect(onError).toHaveBeenCalledTimes(1)
    expect(onError.mock.calls[0][0].name).toBe('Org B (broken)')
  })

  it('counts an org with no recipients/sends as skipped, not failed', async () => {
    const summary = await runOrgDigests([{ name: 'Empty Org' }], async () => ({
      recipients: 0,
      sent: false,
    }))
    expect(summary).toEqual({
      orgs: [{ org: 'Empty Org', recipients: 0, sent: false }],
      digestsSent: 0,
      digestsSkippedNoEmail: 1,
      digestsFailed: 0,
    })
  })

  it('records every failure when all orgs fail, and preserves order', async () => {
    const summary = await runOrgDigests([{ name: 'One' }, { name: 'Two' }], async () => {
      throw new Error('boom')
    })
    expect(summary.digestsFailed).toBe(2)
    expect(summary.digestsSent).toBe(0)
    expect(summary.orgs.map((o) => o.org)).toEqual(['One', 'Two'])
  })

  it('returns zero counts for zero orgs', async () => {
    const summary = await runOrgDigests([], async () => ({ recipients: 1, sent: true }))
    expect(summary).toEqual({ orgs: [], digestsSent: 0, digestsSkippedNoEmail: 0, digestsFailed: 0 })
  })
})
