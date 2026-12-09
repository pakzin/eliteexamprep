/**
 * Resource-library query guard (page-level). The grant-scoped topic
 * list is the authority: a topic filter outside the grant scope must
 * never replace the grant-scoped clause — hand-crafted URLs included.
 * Returns null when the student has no granted topics at all, in
 * which case the page shows the no-access state and queries nothing.
 */

export interface LibraryFilters {
  topic?: string
  difficulty?: string
  year?: string
  board?: string
  q?: string
}

export function buildLibraryWhere(
  topicIds: readonly string[],
  filters: LibraryFilters,
): Record<string, unknown> | null {
  if (topicIds.length === 0) return null
  const where: Record<string, unknown> = {
    isActive: { equals: true },
    topic: { in: [...topicIds] },
  }
  // Same guard as the questions API route: only a granted topic may
  // narrow the clause; an ungranted topic param is ignored, not
  // applied, so it can never widen the result set.
  if (filters.topic && topicIds.includes(filters.topic)) {
    where.topic = { equals: filters.topic }
  }
  if (filters.difficulty) where.difficulty = { equals: filters.difficulty }
  if (filters.year) where.year = { equals: Number(filters.year) }
  if (filters.board) where.board = { equals: filters.board }
  const query = (filters.q ?? '').trim()
  if (query) where.text = { contains: query }
  return where
}
