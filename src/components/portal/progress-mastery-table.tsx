'use client'

import type { ReactNode } from 'react'
import Link from 'next/link'

import { MasteryBadge } from '@/components/MasteryBadge'
import { DataTable, type DataTableColumn } from '@/components/app/DataTable'
import type { MasteryLabel } from '@/lib/mastery'

export interface ProgressMasteryRow {
  id: string
  studentId: string
  studentName: string
  studentEmail: string
  classes: { id: string; name: string }[]
  topicId: string
  topicName: string
  subjectName: string
  label: MasteryLabel
  mastery: number | null
  attemptCount: number
  /** Already formatted with formatDate on the server. */
  lastActivityLabel: string
}

/**
 * Per-student-per-topic mastery on DataTable: search, sort,
 * pagination and CSV export come from DataTable; class/topic/
 * date-range filtering is applied on the server (passed in as
 * the `filters` form) before rows arrive.
 */
export function ProgressMasteryTable({ rows, filters }: { rows: ProgressMasteryRow[]; filters?: ReactNode }) {
  const columns: DataTableColumn<ProgressMasteryRow>[] = [
    {
      key: 'student',
      header: 'Student',
      render: (row) => (
        <div className="min-w-0">
          <Link
            href={`/portal/students/${row.studentId}`}
            className="font-medium underline-offset-4 hover:underline"
          >
            {row.studentName}
          </Link>
          <p className="text-muted-foreground text-xs">{row.studentEmail}</p>
        </div>
      ),
      text: (row) => `${row.studentName} ${row.studentEmail}`,
      sortable: true,
      sortValue: (row) => row.studentName,
    },
    {
      key: 'class',
      header: 'Class',
      render: (row) =>
        row.classes.length === 0 ? (
          <span className="text-muted-foreground">—</span>
        ) : (
          <span>
            {row.classes.map((klass, i) => (
              <span key={klass.id}>
                {i > 0 ? ', ' : ''}
                <Link href={`/portal/classes/${klass.id}`} className="underline-offset-4 hover:underline">
                  {klass.name}
                </Link>
              </span>
            ))}
          </span>
        ),
      text: (row) => row.classes.map((c) => c.name).join(', '),
      sortable: true,
      sortValue: (row) => row.classes.map((c) => c.name).join(', '),
    },
    {
      key: 'topic',
      header: 'Topic',
      render: (row) => <span className="font-medium">{row.topicName}</span>,
      text: (row) => `${row.topicName} ${row.subjectName}`,
      sortable: true,
      sortValue: (row) => row.topicName,
    },
    {
      key: 'subject',
      header: 'Subject',
      render: (row) => row.subjectName || <span className="text-muted-foreground">—</span>,
      text: (row) => row.subjectName,
      sortable: true,
      sortValue: (row) => row.subjectName,
    },
    {
      key: 'mastery',
      header: 'Mastery',
      render: (row) => (
        <span className="inline-flex items-center gap-2">
          <MasteryBadge label={row.label} />
          <span className="tnum">{row.mastery === null ? '—' : `${Math.round(row.mastery * 100)}%`}</span>
        </span>
      ),
      text: (row) => `${row.label} ${row.mastery === null ? '' : `${Math.round(row.mastery * 100)}%`}`,
      sortable: true,
      sortValue: (row) => row.mastery ?? -1,
      className: 'whitespace-nowrap',
    },
    {
      key: 'attempts',
      header: 'Attempts',
      render: (row) => <span className="tnum">{row.attemptCount}</span>,
      text: (row) => String(row.attemptCount),
      sortable: true,
      sortValue: (row) => row.attemptCount,
    },
    {
      key: 'lastActivity',
      header: 'Last activity',
      render: (row) => row.lastActivityLabel,
      text: (row) => row.lastActivityLabel,
      sortable: true,
      sortValue: (row) => row.lastActivityLabel,
    },
  ]

  return (
    <DataTable
      columns={columns}
      rows={rows}
      searchPlaceholder="Search students, classes or topics…"
      pageSize={20}
      csvFilename="class-progress.csv"
      filters={filters}
      empty={
        <p className="text-muted-foreground py-6 text-center text-sm">
          No student-topic rows match these filters.
        </p>
      }
    />
  )
}
