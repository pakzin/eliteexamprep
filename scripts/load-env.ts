/**
 * Load `.env` synchronously, as a side effect, before any other module
 * is evaluated. This file MUST be the first import in scripts that import
 * `payload.config` directly (the seed script): `payload.config.ts`
 * reads DATABASE_URI / PAYLOAD_SECRET at import time to build the
 * database pool, so a `.env` loader that runs later (inside main())
 * would be too late and the pool would be created with an empty
 * connection string. Next.js and the Payload CLI load `.env`
 * themselves, so this is only needed for standalone tsx scripts.
 */
import { readFileSync } from 'node:fs'
import path from 'node:path'

try {
  const text = readFileSync(path.resolve(process.cwd(), '.env'), 'utf8')
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
    if (m && !(m[1] in process.env)) {
      process.env[m[1]] = m[2].trim().replace(/^["']|["']$/g, '')
    }
  }
} catch {
  // No .env file — environment variables are expected instead.
}
