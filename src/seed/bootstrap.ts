/**
 * Super-admin bootstrap. Payload's admin "create first user" flow only
 * works while the users collection is empty, and the seed creates demo
 * users — so a super admin cannot be created that way afterwards.
 * Instead, the seed (and the standalone `scripts/bootstrap-super-admin.ts`)
 * creates one from environment variables when none exists yet.
 *
 *   SUPERADMIN_EMAIL=you@example.com SUPERADMIN_PASSWORD='...' npm run seed
 *
 * Idempotent: if a superAdmin already exists, nothing is created.
 * The password is never logged.
 */
export async function ensureSuperAdmin(payload: {
  find: (args: Record<string, unknown>) => Promise<{ docs: unknown[] }>
  create: (args: Record<string, unknown>) => Promise<unknown>
}): Promise<'created' | 'exists' | 'skipped'> {
  const email = process.env.SUPERADMIN_EMAIL?.trim().toLowerCase()
  const password = process.env.SUPERADMIN_PASSWORD
  const existing: any = await payload.find({
    collection: 'users',
    where: { role: { equals: 'superAdmin' } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  if (existing.docs.length > 0) return 'exists'
  if (!email || !password) {
    console.warn(
      '[bootstrap] No superAdmin exists and SUPERADMIN_EMAIL / SUPERADMIN_PASSWORD are not set — skipping. ' +
        'Set them and re-run `npm run seed` (or `npx tsx scripts/bootstrap-super-admin.ts`) to create one.',
    )
    return 'skipped'
  }
  if (password.length < 8) throw new Error('SUPERADMIN_PASSWORD must be at least 8 characters.')
  await payload.create({
    collection: 'users',
    data: {
      name: 'Super Admin',
      email,
      password,
      role: 'superAdmin',
      status: 'active',
      _verified: true,
    },
    overrideAccess: true,
  })
  console.log(`[bootstrap] Created superAdmin ${email}. Sign in at /admin (or /login).`)
  return 'created'
}
