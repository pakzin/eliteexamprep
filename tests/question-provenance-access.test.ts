import { describe, expect, it } from 'vitest'
import { canReadQuestionPastPaperLink, type Actor } from '../src/lib/access-rules'

const actor = (role: Actor['role']): Actor => ({ id: 'u1', role, organizationId: 'org1' })

describe('canReadQuestionPastPaperLink', () => {
  it('allows staff and superAdmin, never students', () => {
    expect(canReadQuestionPastPaperLink(actor('superAdmin'))).toBe(true)
    expect(canReadQuestionPastPaperLink(actor('orgAdmin'))).toBe(true)
    expect(canReadQuestionPastPaperLink(actor('teacher'))).toBe(true)
    expect(canReadQuestionPastPaperLink(actor('student'))).toBe(false)
    expect(canReadQuestionPastPaperLink(null)).toBe(false)
    expect(canReadQuestionPastPaperLink(undefined)).toBe(false)
  })
  it('is independent of organization: students in the owning org still cannot see the link', () => {
    expect(canReadQuestionPastPaperLink({ id: 's1', role: 'student', organizationId: 'org1' })).toBe(false)
  })
})
