/**
 * Pure before/after diff for audit rows. Audit `before`/`after` are
 * JSON fields: either side may be null (created/deleted rows), a
 * scalar, an array, or an object. A null side must never be indexed
 * as an object — that crashed the audit page on every `invite.sent`
 * row (before: null) until this helper normalised it.
 */

export interface AuditDiffLine {
  key: string
  before: string
  after: string
}

export interface AuditDiffResult {
  kind: 'empty' | 'scalar' | 'keys'
  scalarBefore: string
  scalarAfter: string
  lines: AuditDiffLine[]
  hiddenCount: number
}

function stringifyValue(value: unknown): string {
  if (value === null || value === undefined) return '—'
  const text = typeof value === 'string' ? value : (JSON.stringify(value) ?? '—')
  return text.length > 200 ? `${text.slice(0, 200)}…` : text
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

const EMPTY: AuditDiffResult = { kind: 'empty', scalarBefore: '—', scalarAfter: '—', lines: [], hiddenCount: 0 }

export function auditDiff(before: unknown, after: unknown, limit = 10): AuditDiffResult {
  if (before == null && after == null) return EMPTY
  const beforeObj = asRecord(before)
  const afterObj = asRecord(after)
  if (beforeObj === null && afterObj === null) {
    return { kind: 'scalar', scalarBefore: stringifyValue(before), scalarAfter: stringifyValue(after), lines: [], hiddenCount: 0 }
  }
  // One-sided rows (created/deleted): the missing side is an empty object.
  const left = beforeObj ?? {}
  const right = afterObj ?? {}
  const keys = [...new Set([...Object.keys(left), ...Object.keys(right)])]
  const changed = keys.filter((k) => JSON.stringify(left[k] ?? null) !== JSON.stringify(right[k] ?? null))
  const shown = changed.slice(0, limit)
  return {
    kind: 'keys',
    scalarBefore: '—',
    scalarAfter: '—',
    lines: shown.map((k) => ({ key: k, before: stringifyValue(left[k] ?? null), after: stringifyValue(right[k] ?? null) })),
    hiddenCount: changed.length - shown.length,
  }
}
