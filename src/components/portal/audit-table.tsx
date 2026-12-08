'use client'

import React from 'react'
import { ScrollText } from 'lucide-react'

import { DataTable, type DataTableColumn } from '@/components/app/DataTable'
import { Badge } from '@/components/ui/badge'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { EmptyState } from '@/components/app/States'

export interface AuditTableRow {
  id: string
  actorName: string
  actorRole: string | null
  organizationName: string
  action: string
  targetType: string
  targetId: string
  before: unknown
  after: unknown
  ip: string | null
  /** Already formatted with formatDateTime on the server. */
  timeLabel: string
  /** ISO timestamp, for sorting. */
  timeIso: string
}

import { auditDiff } from '@/components/portal/audit-diff'

/** Changed keys only: `key: before → after`, one per line. */
function DiffCell({ before, after }: { before: unknown; after: unknown }) {
  const diff = auditDiff(before, after)
  if (diff.kind === 'empty') return <span className="text-muted-foreground">—</span>
  if (diff.kind === 'scalar') {
    return (
      <span className="break-all">
        {diff.scalarBefore} → {diff.scalarAfter}
      </span>
    )
  }
  if (diff.lines.length === 0) return <span className="text-muted-foreground">No field changes recorded.</span>
  return (
    <ul className="space-y-0.5">
      {diff.lines.map((line) => (
        <li key={line.key} className="break-all">
          <span className="font-medium">{line.key}:</span> {line.before}
          {' → '}
          {line.after}
        </li>
      ))}
      {diff.hiddenCount > 0 && (
        <li className="text-muted-foreground">+ {diff.hiddenCount} more changed field(s).</li>
      )}
    </ul>
  )
}

/**
 * Audit log on DataTable: search, action filter, sort, pagination
 * and CSV export. Rows arrive org-scoped from the server page;
 * the browser never decides the scope.
 */
export function AuditTable({ rows }: { rows: AuditTableRow[] }) {
  const [actionFilter, setActionFilter] = React.useState('__all')
  const actions = React.useMemo(() => [...new Set(rows.map((r) => r.action))].sort(), [rows])
  const filtered = actionFilter === '__all' ? rows : rows.filter((r) => r.action === actionFilter)

  const columns: DataTableColumn<AuditTableRow>[] = [
    {
      key: 'actor',
      header: 'Actor',
      render: (row) => <span className="font-medium">{row.actorName}</span>,
      text: (row) => row.actorName,
      sortable: true,
      sortValue: (row) => row.actorName,
    },
    {
      key: 'role',
      header: 'Role',
      render: (row) =>
        row.actorRole ? <Badge variant="secondary">{row.actorRole}</Badge> : <span className="text-muted-foreground">—</span>,
      text: (row) => row.actorRole ?? '',
      sortable: true,
      sortValue: (row) => row.actorRole ?? '',
    },
    {
      key: 'organization',
      header: 'Organization',
      render: (row) => row.organizationName,
      text: (row) => row.organizationName,
      sortable: true,
      sortValue: (row) => row.organizationName,
    },
    {
      key: 'action',
      header: 'Action',
      render: (row) => <span className="font-medium whitespace-nowrap">{row.action}</span>,
      text: (row) => row.action,
      sortable: true,
      sortValue: (row) => row.action,
    },
    {
      key: 'target',
      header: 'Target',
      render: (row) => (
        <span className="whitespace-nowrap">
          {row.targetType} · <span className="tnum">{row.targetId.slice(0, 8)}</span>
        </span>
      ),
      text: (row) => `${row.targetType} ${row.targetId}`,
      sortable: true,
      sortValue: (row) => row.targetType,
    },
    {
      key: 'diff',
      header: 'Before / after',
      render: (row) => (
        <div className="min-w-[240px] max-w-[420px] text-xs">
          <DiffCell before={row.before} after={row.after} />
        </div>
      ),
      text: (row) => `${JSON.stringify(row.before ?? null)} ${JSON.stringify(row.after ?? null)}`,
      className: 'align-top',
    },
    {
      key: 'ip',
      header: 'IP',
      render: (row) => <span className="tnum">{row.ip ?? '—'}</span>,
      text: (row) => row.ip ?? '',
      className: 'hidden lg:table-cell whitespace-nowrap',
    },
    {
      key: 'time',
      header: 'Time',
      render: (row) => <span className="whitespace-nowrap">{row.timeLabel}</span>,
      text: (row) => row.timeLabel,
      sortable: true,
      sortValue: (row) => row.timeIso,
      className: 'whitespace-nowrap',
    },
  ]

  const filters = (
    <div className="flex min-w-0 flex-1 items-center gap-2 sm:flex-none">
      <Label htmlFor="audit-action-filter" className="shrink-0">
        Action
      </Label>
      <Select value={actionFilter} onValueChange={setActionFilter}>
        <SelectTrigger id="audit-action-filter" className="w-full min-w-0 sm:w-[220px]">
          <SelectValue placeholder="All actions" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="__all">All actions</SelectItem>
          {actions.map((a) => (
            <SelectItem key={a} value={a}>
              {a}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )

  return (
    <div className="overflow-x-auto">
      <DataTable
        columns={columns}
        rows={filtered}
        searchPlaceholder="Search actor, action or target…"
        pageSize={20}
        csvFilename="audit-log.csv"
        filters={filters}
        empty={
          <EmptyState
            icon={ScrollText}
            title="No audit entries match"
            description={
              rows.length === 0
                ? 'Grants, invites, role changes, deactivations, class deletions and content publishing will appear here as they happen.'
                : 'Try a different search or action filter.'
            }
          />
        }
      />
    </div>
  )
}
