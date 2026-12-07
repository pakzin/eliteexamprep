import { NextResponse } from 'next/server'
import { getPayloadClient } from '@/lib/payload'

export const dynamic = 'force-dynamic'

/**
 * GET /api/health — liveness check: pings the database and
 * returns the app version and current time. No auth: it reveals
 * nothing about users or data, only that the app and database
 * are up.
 */
export async function GET() {
  const started = Date.now()
  try {
    const payload = await getPayloadClient()
    await payload.find({ collection: 'organizations', limit: 1, depth: 0, overrideAccess: true })
    return NextResponse.json({
      status: 'ok',
      version: '0.1.0',
      time: new Date().toISOString(),
      databaseMs: Date.now() - started,
    })
  } catch (e) {
    return NextResponse.json(
      {
        status: 'error',
        version: '0.1.0',
        time: new Date().toISOString(),
        error: e instanceof Error ? e.message : 'Database check failed.',
      },
      { status: 503 },
    )
  }
}
