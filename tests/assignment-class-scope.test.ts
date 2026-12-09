import { describe, expect, it } from 'vitest'
import { Assignments } from '../src/collections/Assignments'

/**
 * Assignment class scoping (Sprint 4, G3): the create rule checked
 * only the organization, and the update rule was an org-wide Where,
 * so a teacher could create/update assignments for classes they do
 * not teach via REST. The app route already enforced the class
 * check; the collection rules now mirror it.
 */

const classesById: Record<string, { id: string; organization: string; teachers: string[] }> = {
  'class-1': { id: 'class-1', organization: 'org-a', teachers: ['tea-a'] },
  'class-2': { id: 'class-2', organization: 'org-a', teachers: ['tea-b'] },
  'class-9': { id: 'class-9', organization: 'org-b', teachers: ['tea-a'] },
}

function fakeReq(user: { id: string; role: string; organization?: string } | null) {
  return {
    user,
    payload: {
      find: async () => ({
        docs: Object.values(classesById).filter((c) => c.teachers.includes(user?.id ?? '')),
      }),
      findByID: async ({ id }: { id: string }) => classesById[id] ?? null,
    },
  } as never
}

const create = Assignments.access!.create as (args: never) => Promise<unknown> | unknown
const update = Assignments.access!.update as (args: never) => Promise<unknown> | unknown

describe('assignments create: class scope', () => {
  it('teacher creates only for classes they teach in their own org', async () => {
    const teacher = fakeReq({ id: 'tea-a', role: 'teacher', organization: 'org-a' })
    expect(await create({ req: teacher, data: { organization: 'org-a', class: 'class-1' } } as never)).toBe(true)
    expect(await create({ req: teacher, data: { organization: 'org-a', class: 'class-2' } } as never)).toBe(false)
    // Teaches class-9, but it belongs to another org.
    expect(await create({ req: teacher, data: { organization: 'org-a', class: 'class-9' } } as never)).toBe(false)
    expect(await create({ req: teacher, data: { organization: 'org-b', class: 'class-9' } } as never)).toBe(false)
    expect(await create({ req: teacher, data: { organization: 'org-a', class: 'missing' } } as never)).toBe(false)
    expect(await create({ req: teacher, data: { organization: 'org-a' } } as never)).toBe(false)
  })

  it('orgAdmin creates for any class in their org, never cross-org', async () => {
    const orgAdmin = fakeReq({ id: 'adm-a', role: 'orgAdmin', organization: 'org-a' })
    expect(await create({ req: orgAdmin, data: { organization: 'org-a', class: 'class-2' } } as never)).toBe(true)
    expect(await create({ req: orgAdmin, data: { organization: 'org-a', class: 'class-9' } } as never)).toBe(false)
    expect(await create({ req: orgAdmin, data: { organization: 'org-b', class: 'class-9' } } as never)).toBe(false)
  })

  it('students and anonymous callers cannot create', async () => {
    expect(await create({ req: fakeReq({ id: 'stu-a', role: 'student', organization: 'org-a' }), data: { organization: 'org-a', class: 'class-1' } } as never)).toBe(false)
    expect(await create({ req: fakeReq(null), data: { organization: 'org-a', class: 'class-1' } } as never)).toBe(false)
    expect(await create({ req: fakeReq({ id: 'sup', role: 'superAdmin' }), data: { organization: 'org-b', class: 'class-9' } } as never)).toBe(true)
  })
})

describe('assignments update: class scope', () => {
  it('teacher update Where is confined to taught classes in their org', async () => {
    const teacher = fakeReq({ id: 'tea-a', role: 'teacher', organization: 'org-a' })
    expect(await update({ req: teacher } as never)).toEqual({
      // class-9 is taught by this teacher too, but belongs to
      // org-b; the org clause in the Where excludes its rows.
      and: [{ organization: { equals: 'org-a' } }, { class: { in: ['class-1', 'class-9'] } }],
    })
  })

  it('orgAdmin update stays org-wide; students and anonymous get false', async () => {
    expect(await update({ req: fakeReq({ id: 'adm-a', role: 'orgAdmin', organization: 'org-a' }) } as never)).toEqual({
      organization: { equals: 'org-a' },
    })
    expect(await update({ req: fakeReq({ id: 'stu-a', role: 'student', organization: 'org-a' }) } as never)).toBe(false)
    expect(await update({ req: fakeReq(null) } as never)).toBe(false)
    expect(await update({ req: fakeReq({ id: 'sup', role: 'superAdmin' }) } as never)).toBe(true)
  })
})
