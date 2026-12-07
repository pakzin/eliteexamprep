import { describe, expect, it } from 'vitest'
import {
  canAccessAuditLog,
  canAccessOwnPracticeRow,
  canStudentReadAssignment,
  type Actor,
} from '../src/lib/access-rules'

const student: Actor = { id: 'stu-1', role: 'student', organizationId: 'org-1' }
const otherStudent: Actor = { id: 'stu-2', role: 'student', organizationId: 'org-1' }
const orgAdmin: Actor = { id: 'adm-1', role: 'orgAdmin', organizationId: 'org-1' }
const teacher: Actor = { id: 'tea-1', role: 'teacher', organizationId: 'org-1', classIds: ['c1'] }
const superAdmin: Actor = { id: 'sup-1', role: 'superAdmin', organizationId: null }

describe('new collection access rules', () => {
  it('students see only their own practice rows', () => {
    expect(canAccessOwnPracticeRow(student, 'stu-1')).toBe(true)
    expect(canAccessOwnPracticeRow(student, 'stu-2')).toBe(false)
    expect(canAccessOwnPracticeRow(otherStudent, 'stu-1')).toBe(false)
  })

  it('staff see only students in scope', () => {
    expect(canAccessOwnPracticeRow(orgAdmin, 'stu-1', ['stu-1'])).toBe(true)
    expect(canAccessOwnPracticeRow(orgAdmin, 'stu-9', ['stu-1'])).toBe(false)
    expect(canAccessOwnPracticeRow(teacher, 'stu-1', ['stu-1'])).toBe(true)
    expect(canAccessOwnPracticeRow(teacher, 'stu-9', ['stu-1'])).toBe(false)
  })

  it('superAdmins see all practice rows', () => {
    expect(canAccessOwnPracticeRow(superAdmin, 'anyone')).toBe(true)
  })

  it('audit logs: superAdmin all, orgAdmin own org only', () => {
    expect(canAccessAuditLog(superAdmin, 'org-2')).toBe(true)
    expect(canAccessAuditLog(orgAdmin, 'org-1')).toBe(true)
    expect(canAccessAuditLog(orgAdmin, 'org-2')).toBe(false)
    expect(canAccessAuditLog(teacher, 'org-1')).toBe(false)
    expect(canAccessAuditLog(student, 'org-1')).toBe(false)
  })

  it('students read assignments only for their classes', () => {
    expect(canStudentReadAssignment(student, 'c1', ['c1', 'c2'])).toBe(true)
    expect(canStudentReadAssignment(student, 'c9', ['c1', 'c2'])).toBe(false)
    expect(canStudentReadAssignment(superAdmin, 'c9', [])).toBe(true)
  })

  it('seat enforcement helpers still hold', async () => {
    const { enforceSeatLimit, hasSeatAvailable } = await import('../src/lib/access-rules')
    expect(enforceSeatLimit(10, 10).allowed).toBe(false)
    expect(enforceSeatLimit(10, 9).allowed).toBe(true)
    expect(hasSeatAvailable(5, 5)).toBe(false)
  })
})
