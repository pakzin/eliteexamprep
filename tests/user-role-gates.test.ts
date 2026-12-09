import { describe, expect, it } from 'vitest'
import { Organizations } from '../src/collections/Organizations'
import { Users } from '../src/collections/Users'

/**
 * User status/role guards (Sprint 4, G4) and the Organizations
 * admin-panel alignment (S3).
 */

const reqOf = (role: string | undefined) =>
  ({ req: { user: role === undefined ? undefined : { role } } }) as never

function fieldOf(collection: { fields: { name: string; access?: Record<string, (args: never) => boolean> }[] }, name: string) {
  const field = collection.fields.find((f) => f.name === name)
  expect(field, `field ${name} exists`).toBeTruthy()
  return field!.access ?? {}
}

describe('users.status field gate', () => {
  it('only superAdmins and orgAdmins may change status via REST', () => {
    const update = fieldOf(Users as never, 'status').update
    expect(typeof update).toBe('function')
    expect(update!(reqOf('student'))).toBe(false)
    expect(update!(reqOf('teacher'))).toBe(false)
    expect(update!(reqOf(undefined))).toBe(false)
    expect(update!(reqOf('orgAdmin'))).toBe(true)
    expect(update!(reqOf('superAdmin'))).toBe(true)
  })

  it('status has no create/read gate (invite/accept flows set it with overrideAccess)', () => {
    const access = fieldOf(Users as never, 'status')
    expect(access.create).toBeUndefined()
    expect(access.read).toBeUndefined()
  })
})

describe('role escalation hook', () => {
  const hook = (Users.hooks!.beforeChange as ((args: never) => Promise<unknown>)[])[0]
  const run = (args: Record<string, unknown>) => hook(args as never)

  it('blocks an orgAdmin creating a superAdmin', async () => {
    await expect(
      run({ data: { role: 'superAdmin' }, operation: 'create', req: { user: { role: 'orgAdmin' } } }),
    ).rejects.toThrow('Only a super admin may assign the superAdmin role.')
  })

  it('blocks an orgAdmin promoting a user to superAdmin, or demoting a superAdmin', async () => {
    await expect(
      run({
        data: { role: 'superAdmin' },
        operation: 'update',
        originalDoc: { role: 'teacher' },
        req: { user: { role: 'orgAdmin' } },
      }),
    ).rejects.toThrow('Only a super admin may assign or remove the superAdmin role.')
    await expect(
      run({
        data: { role: 'teacher' },
        operation: 'update',
        originalDoc: { role: 'superAdmin' },
        req: { user: { role: 'orgAdmin' } },
      }),
    ).rejects.toThrow('Only a super admin may assign or remove the superAdmin role.')
  })

  it('allows orgAdmin role changes that do not touch superAdmin', async () => {
    const data = { role: 'student' }
    await expect(
      run({
        data,
        operation: 'update',
        originalDoc: { role: 'teacher' },
        req: { user: { role: 'orgAdmin' } },
      }),
    ).resolves.toBe(data)
    await expect(
      run({ data: { role: 'teacher' }, operation: 'create', req: { user: { role: 'orgAdmin' } } }),
    ).resolves.toEqual({ role: 'teacher' })
  })

  it('allows system writes with no session user, and superAdmin actors', async () => {
    await expect(
      run({ data: { role: 'superAdmin' }, operation: 'create', req: {} }),
    ).resolves.toEqual({ role: 'superAdmin' })
    await expect(
      run({
        data: { role: 'superAdmin' },
        operation: 'update',
        originalDoc: { role: 'teacher' },
        req: { user: { role: 'superAdmin' } },
      }),
    ).resolves.toEqual({ role: 'superAdmin' })
  })

  it('does not interfere when role is untouched', async () => {
    const data = { name: 'New Name' }
    await expect(
      run({
        data,
        operation: 'update',
        originalDoc: { role: 'teacher' },
        req: { user: { role: 'orgAdmin' } },
      }),
    ).resolves.toBe(data)
  })
})

describe('organizations admin-panel rule (S3)', () => {
  it('admits only superAdmins', () => {
    const admin = (Organizations.access as { admin: (args: never) => boolean }).admin
    expect(admin(reqOf('superAdmin'))).toBe(true)
    expect(admin(reqOf('orgAdmin'))).toBe(false)
    expect(admin(reqOf('teacher'))).toBe(false)
    expect(admin(reqOf('student'))).toBe(false)
    expect(admin(reqOf(undefined))).toBe(false)
  })
})
