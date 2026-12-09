import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { Questions } from '../src/collections/Questions'
import { publicQuestionView } from '../src/lib/access-rules'

/**
 * Parts-rule guard (Sprint 4): per-part answers live inside the
 * `parts` JSON field. Two independent mechanisms must both hold, or
 * a future change silently loses part text (server reads without
 * overrideAccess get no `parts` at all for students) or leaks part
 * answers (a caller that forgets to strip them).
 *
 * 1. The collection field rule hides `parts` from students via REST.
 * 2. publicQuestionView strips `parts` for students, so callers that
 *    project through it cannot leak part answers by omission.
 * 3. A source scan requires every Local API questions READ in the
 *    app to use overrideAccess (the field rule is then bypassed
 *    deliberately, and the call site strips for itself).
 */

function reqOf(role: string | undefined) {
  // Field rules receive { req }, and req.user may be undefined.
  return { req: { user: role === undefined ? undefined : ({ role } as never) } } as never
}

describe('parts field rule', () => {
  it('hides parts from students and anonymous readers, shows them to staff', () => {
    const parts = (Questions.fields as { name: string; access?: { read?: (args: never) => boolean } }[]).find(
      (f) => f.name === 'parts',
    )
    expect(parts, 'parts field exists').toBeTruthy()
    const read = parts!.access?.read
    expect(typeof read).toBe('function')
    expect(read!(reqOf('student'))).toBe(false)
    expect(read!(reqOf(undefined))).toBe(false)
    expect(read!(reqOf('orgAdmin'))).toBe(true)
    expect(read!(reqOf('teacher'))).toBe(true)
    expect(read!(reqOf('superAdmin'))).toBe(true)
  })
})

describe('publicQuestionView strips part keys too', () => {
  const doc = {
    text: 'Find x.',
    correctAnswer: '3',
    workedSolution: 'Because.',
    parts: [{ label: 'a', text: 'Find x.', correctAnswer: '3', workedSolution: 'Because.', marks: 2 }],
  }
  it('keeps part display fields but removes per-part answer keys for students', () => {
    const view = publicQuestionView(doc, { role: 'student' })
    expect(view).not.toHaveProperty('correctAnswer')
    expect(view).not.toHaveProperty('workedSolution')
    expect(view.text).toBe('Find x.')
    const parts = view.parts as { label: string; text: string; marks: number }[]
    expect(parts).toHaveLength(1)
    expect(parts[0].label).toBe('a')
    expect(parts[0].text).toBe('Find x.')
    expect(parts[0].marks).toBe(2)
    expect(parts[0]).not.toHaveProperty('correctAnswer')
    expect(parts[0]).not.toHaveProperty('workedSolution')
  })

  it('keeps parts and keys for staff and for revealed marking feedback', () => {
    const staff = publicQuestionView(doc, { role: 'teacher' })
    expect(staff).toHaveProperty('parts')
    const revealed = publicQuestionView(doc, { role: 'student', revealed: true })
    expect((revealed.parts as { correctAnswer: string }[])[0].correctAnswer).toBe('3')
  })
})

describe('questions reads use overrideAccess (source scan)', () => {
  function* walk(dir: string): Generator<string> {
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry)
      if (statSync(full).isDirectory()) {
        if (entry === 'node_modules') continue
        yield* walk(full)
      } else if (/\.(ts|tsx)$/.test(entry)) {
        yield full
      }
    }
  }

  it('every payload.find/findByID on questions in src/app, src/lib and src/components passes overrideAccess', () => {
    const roots = ['src/app', 'src/lib', 'src/components'].map((d) => join(process.cwd(), d))
    const offenders: string[] = []
    for (const root of roots) {
      for (const file of walk(root)) {
        const text = readFileSync(file, 'utf8')
        let index = 0
        while (true) {
          const at = text.indexOf("collection: 'questions'", index)
          if (at === -1) break
          index = at + 1
          // Only reads: the call just before must be payload.find/findByID.
          const before = text.slice(Math.max(0, at - 200), at)
          if (!/payload\.(find|findByID)\s*\(\s*\{[^}]*$/.test(before)) continue
          const after = text.slice(at, at + 600)
          if (!after.includes('overrideAccess: true')) {
            offenders.push(`${file} :: ${text.slice(at, at + 120).replace(/\n/g, ' ')}`)
          }
        }
      }
    }
    expect(offenders).toEqual([])
  })
})
