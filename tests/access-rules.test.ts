import { describe, expect, it } from 'vitest'
import {
  canInviteStudent,
  canInviteTeacher,
  canSeeStudent,
  canStudentReadQuestion,
  enforceSeatLimit,
  hasSeatAvailable,
  publicQuestionView,
  type Actor,
} from '../src/lib/access-rules'

const orgA = { id: 'org-a', type: 'institute' as const, status: 'active' as const }
const orgB = { id: 'org-b', type: 'institute' as const, status: 'active' as const }
const studentA: Actor = { id: 'student-a', role: 'student', organizationId: 'org-a', status: 'active' }
const studentB: Actor = { id: 'student-b', role: 'student', organizationId: 'org-b', status: 'active' }

const grantA = {
  organizationId: 'org-a',
  subjectId: 'maths',
  seatLimit: 10,
  startDate: new Date(Date.now() - 86400000).toISOString(),
  endDate: new Date(Date.now() + 86400000).toISOString(),
  isActive: true,
}
const question = { id: 'q1', subjectId: 'maths', isActive: true }

describe('student question access', () => {
  it('allows a student to read a granted, active question', () => {
    expect(canStudentReadQuestion(studentA, question, [grantA], orgA)).toBe(true)
  })

  it('denies organization B data to a student of organization A', () => {
    const grantB = { ...grantA, organizationId: 'org-b' }
    expect(canStudentReadQuestion(studentA, question, [grantB], orgA)).toBe(false)
    expect(canStudentReadQuestion(studentB, question, [grantA], orgB)).toBe(false)
  })

  it('denies ungranted exams', () => {
    expect(canStudentReadQuestion(studentA, { ...question, subjectId: 'physics' }, [grantA], orgA)).toBe(false)
    expect(canStudentReadQuestion(studentA, question, [], orgA)).toBe(false)
  })

  it('denies inactive, expired, not-yet-started and suspended access', () => {
    expect(canStudentReadQuestion(studentA, question, [{ ...grantA, isActive: false }], orgA)).toBe(false)
    expect(
      canStudentReadQuestion(studentA, question, [{ ...grantA, endDate: new Date(Date.now() - 1000).toISOString() }], orgA),
    ).toBe(false)
    expect(
      canStudentReadQuestion(studentA, question, [{ ...grantA, startDate: new Date(Date.now() + 86400000).toISOString() }], orgA),
    ).toBe(false)
    expect(canStudentReadQuestion(studentA, question, [grantA], { ...orgA, status: 'suspended' })).toBe(false)
    expect(canStudentReadQuestion(studentA, { ...question, isActive: false }, [grantA], orgA)).toBe(false)
  })

  it('hides correctAnswer and workedSolution from students', () => {
    const q = { slug: 'q', correctAnswer: '3', workedSolution: 'Because.', text: 'x?' }
    const hidden = publicQuestionView(q, { role: 'student' })
    expect('correctAnswer' in hidden).toBe(false)
    expect('workedSolution' in hidden).toBe(false)
    expect(hidden.text).toBe('x?')
    const revealed = publicQuestionView(q, { role: 'student', revealed: true })
    expect(revealed.correctAnswer).toBe('3')
    const staff = publicQuestionView(q, { role: 'teacher' })
    expect(staff.correctAnswer).toBe('3')
  })
})

describe('seat limits', () => {
  it('allows invites below the limit and blocks at it', () => {
    expect(hasSeatAvailable(10, 9)).toBe(true)
    expect(hasSeatAvailable(10, 10)).toBe(false)
    expect(enforceSeatLimit(10, 10).allowed).toBe(false)
    expect(enforceSeatLimit(10, 9, 1).allowed).toBe(true)
    expect(enforceSeatLimit(10, 9, 2).allowed).toBe(false)
  })
})

describe('independent teacher rule', () => {
  const independent = { id: 'org-ind', type: 'independentTeacher' as const, status: 'active' as const }
  const admin: Actor = { id: 'admin', role: 'orgAdmin', organizationId: 'org-ind' }

  it('an independent teacher cannot invite teachers', () => {
    expect(canInviteTeacher(admin, independent).allowed).toBe(false)
    expect(canInviteTeacher({ ...admin, organizationId: 'org-a' }, orgA).allowed).toBe(true)
    expect(canInviteTeacher({ ...admin, organizationId: 'org-a' }, orgA).allowed).toBe(true)
  })

  it('an independent teacher can still invite students', () => {
    expect(canInviteStudent(admin, independent).allowed).toBe(true)
  })

  it('a teacher cannot invite teachers, and cross-org invites fail', () => {
    const teacher: Actor = { id: 't', role: 'teacher', organizationId: 'org-a' }
    expect(canInviteTeacher(teacher, orgA).allowed).toBe(false)
    expect(canInviteTeacher(admin, orgB).allowed).toBe(false)
  })
})

describe('teacher student visibility', () => {
  it('teachers see only students in their own classes', () => {
    const teacher: Actor = { id: 't1', role: 'teacher', organizationId: 'org-a', classIds: ['class-1'] }
    expect(canSeeStudent(teacher, { id: 's1', organizationId: 'org-a' }, ['class-1'])).toBe(true)
    expect(canSeeStudent(teacher, { id: 's2', organizationId: 'org-a' }, ['class-2'])).toBe(false)
    expect(canSeeStudent(teacher, { id: 's3', organizationId: 'org-b' }, ['class-1'])).toBe(false)
    const admin: Actor = { id: 'a1', role: 'orgAdmin', organizationId: 'org-a' }
    expect(canSeeStudent(admin, { id: 's2', organizationId: 'org-a' }, ['class-2'])).toBe(true)
  })
})
