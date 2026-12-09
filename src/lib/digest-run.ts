/**
 * Per-organization digest runner — the isolation guarantee behind the
 * weekly digest: one failing organization must not abort the run,
 * and its failure must be recorded (digestsFailed) while the
 * remaining organizations still get their digests.
 *
 * The route owns all Payload/Email I/O; this runner owns only the
 * loop and the counting, so the failure path is unit-testable
 * without staging a broken organization in a database.
 */

export interface DigestOrgResult {
  org: string
  recipients: number
  sent: boolean
}

export interface DigestRunSummary {
  orgs: DigestOrgResult[]
  digestsSent: number
  digestsSkippedNoEmail: number
  digestsFailed: number
}

export async function runOrgDigests<T extends { name: string }>(
  orgs: readonly T[],
  processOrg: (org: T) => Promise<{ recipients: number; sent: boolean }>,
  onError?: (org: T, error: unknown) => void,
): Promise<DigestRunSummary> {
  let sent = 0
  let skipped = 0
  let failed = 0
  const perOrg: DigestOrgResult[] = []

  for (const org of orgs) {
    try {
      const result = await processOrg(org)
      if (result.sent) sent += 1
      else skipped += 1
      perOrg.push({ org: org.name, recipients: result.recipients, sent: result.sent })
    } catch (e) {
      failed += 1
      perOrg.push({ org: org.name, recipients: 0, sent: false })
      onError?.(org, e)
    }
  }

  return { orgs: perOrg, digestsSent: sent, digestsSkippedNoEmail: skipped, digestsFailed: failed }
}
