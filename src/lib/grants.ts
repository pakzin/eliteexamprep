import type { Payload } from 'payload'
import { enforceSeatLimit, idOf } from './access-rules'

export interface GrantDoc {
  id: string
  organizationId: string
  subjectId: string
  qualificationId: string | null
  boardId: string | null
  seatLimit: number
  startDate: string
  endDate: string
  isActive: boolean
  subjectName?: string
  boardName?: string
  qualificationName?: string
}

export async function getLiveGrants(
  payload: Payload,
  organizationId: string,
  now: Date = new Date(),
): Promise<GrantDoc[]> {
  const res = await payload.find({
    collection: 'examAccess',
    where: {
      and: [
        { organization: { equals: organizationId } },
        { isActive: { equals: true } },
        { startDate: { less_than_equal: now.toISOString() } },
        { endDate: { greater_than_equal: now.toISOString() } },
      ],
    },
    limit: 100,
    depth: 1,
    overrideAccess: true,
  })
  return res.docs.map((g: any) => ({
    id: String(g.id),
    organizationId: idOf(g.organization) ?? organizationId,
    subjectId: idOf(g.subject) ?? '',
    qualificationId: idOf(g.qualification),
    boardId: idOf(g.board),
    seatLimit: g.seatLimit,
    startDate: g.startDate,
    endDate: g.endDate,
    isActive: g.isActive,
    subjectName: typeof g.subject === 'object' ? g.subject?.name : undefined,
    boardName: typeof g.board === 'object' ? g.board?.name : undefined,
    qualificationName: typeof g.qualification === 'object' ? g.qualification?.name : undefined,
  }))
}

export async function getAccessibleTopicIds(
  payload: Payload,
  grants: GrantDoc[],
): Promise<string[]> {
  const subjectIds = [...new Set(grants.map((g) => g.subjectId).filter(Boolean))]
  if (subjectIds.length === 0) return []
  const topics = await payload.find({
    collection: 'topics',
    where: { subject: { in: subjectIds } },
    limit: 1000,
    depth: 0,
    overrideAccess: true,
  })
  return topics.docs.map((t) => String(t.id))
}

/**
 * Seats used = ACTIVE students only. Invited students do not hold a
 * seat until they accept, and seat limits are re-checked at accept
 * time (see `enforceSeatsForAccept`) because seats can fill up
 * between invite creation and acceptance.
 */
export async function countSeatsUsed(payload: Payload, organizationId: string): Promise<number> {
  return countActiveStudents(payload, organizationId)
}

export async function countActiveStudents(payload: Payload, organizationId: string): Promise<number> {
  const res = await payload.find({
    collection: 'users',
    where: {
      and: [
        { organization: { equals: organizationId } },
        { role: { equals: 'student' } },
        { status: { equals: 'active' } },
      ],
    },
    limit: 0,
    depth: 0,
    overrideAccess: true,
  })
  return res.totalDocs
}

/**
 * Binding seat limit for an organization: the class's linked grant
 * when there is one, otherwise the smallest live grant limit. Null
 * when the organization has no grants at all (nothing to enforce).
 */
export async function getBindingSeatLimit(
  payload: Payload,
  organizationId: string,
  classId?: string | null,
): Promise<number | null> {
  if (classId) {
    const klass: any = await payload
      .findByID({ collection: 'classes', id: classId, depth: 1, overrideAccess: true })
      .catch(() => null)
    const grantId = idOf(klass?.examAccess)
    if (grantId) {
      const grant: any = await payload
        .findByID({ collection: 'examAccess', id: grantId, depth: 0, overrideAccess: true })
        .catch(() => null)
      if (grant) return grant.seatLimit
    }
  }
  const grants = await getLiveGrants(payload, organizationId)
  if (grants.length === 0) return null
  return Math.min(...grants.map((g) => g.seatLimit))
}

/** Re-checked at invite acceptance: block when no seat is free. */
export async function enforceSeatsForAccept(
  payload: Payload,
  organizationId: string,
  classId?: string | null,
): Promise<{ allowed: boolean; reason?: string }> {
  const seatLimit = await getBindingSeatLimit(payload, organizationId, classId)
  if (seatLimit === null) return { allowed: true }
  const used = await countActiveStudents(payload, organizationId)
  return enforceSeatLimit(seatLimit, used, 1)
}
