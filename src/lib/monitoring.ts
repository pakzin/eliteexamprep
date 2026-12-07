/**
 * Optional error monitoring. With no SENTRY_DSN set this module
 * does nothing at all. With a DSN it sends a minimal Sentry store
 * event (no SDK dependency) — enough to surface server errors in a
 * pilot without adding a heavy client bundle. Failures to report
 * never throw, so monitoring can never break a request.
 */

export interface SentryDsnParts {
  host: string
  projectId: string
  publicKey: string
}

export function parseSentryDsn(dsn: string): SentryDsnParts | null {
  try {
    const url = new URL(dsn)
    const publicKey = url.username
    const projectId = url.pathname.replace(/^\//, '').split('/').pop() ?? ''
    if (!publicKey || !projectId) return null
    return { host: url.host, projectId, publicKey }
  } catch {
    return null
  }
}

export async function reportError(
  error: unknown,
  context: Record<string, unknown> = {},
  deps: { fetchFn?: typeof fetch; dsn?: string } = {},
): Promise<boolean> {
  const dsn = deps.dsn ?? process.env.SENTRY_DSN
  if (!dsn) return false
  const parts = parseSentryDsn(dsn)
  if (!parts) return false
  const message = error instanceof Error ? error.message : String(error)
  try {
    const fetchFn = deps.fetchFn ?? fetch
    const res = await fetchFn(
      `https://${parts.host}/api/${parts.projectId}/store/?sentry_version=7&sentry_key=${parts.publicKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Sentry-Auth': `Sentry sentry_version=7, sentry_key=${parts.publicKey}` },
        body: JSON.stringify({
          message,
          level: 'error',
          timestamp: Math.floor(Date.now() / 1000),
          extra: context,
        }),
      },
    )
    return res.ok
  } catch {
    return false
  }
}
