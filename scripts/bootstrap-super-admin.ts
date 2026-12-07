/**
 * Create the super-admin account from SUPERADMIN_EMAIL / SUPERADMIN_PASSWORD
 * when none exists yet. Standalone version of the bootstrap the seed runs.
 * Usage:  SUPERADMIN_EMAIL=you@example.com SUPERADMIN_PASSWORD='...' npx tsx scripts/bootstrap-super-admin.ts
 */
import './load-env'
import { getPayload } from 'payload'
import config from '../payload.config'
import { ensureSuperAdmin } from '../src/seed/bootstrap'

async function main() {
  const payload = await getPayload({ config })
  await ensureSuperAdmin(payload as never)
  process.exit(0)
}

main().catch((e) => {
  console.error('[bootstrap] Failed:', e instanceof Error ? e.message : e)
  process.exit(1)
})
