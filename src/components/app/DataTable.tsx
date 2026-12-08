'use client'

import * as React from 'react'
import { ArrowDown, ArrowUp, ArrowUpDown, Download, Search } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { cn } from '@/lib/utils'

export type DataTableColumn<T> = {
  key: string
  header: string
  render: (row: T) => React.ReactNode
  /** Text used for search matching and CSV export. */
  text?: (row: T) => string
  sortable?: boolean
  sortValue?: (row: T) => string | number
  className?: string
}

function toCsvCell(value: string): string {
  return /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value
}

/**
 * Generic table with search, sort, filter, pagination, a sticky
 * header and CSV export. Filtering is done by the caller through
 * `filters` (rendered above the table) applied before rows arrive;
 * search here matches the columns' `text` values.
 */
export function DataTable<T extends { id: string }>({
  columns,
  rows,
  searchPlaceholder = 'Search…',
  pageSize = 10,
  csvFilename = 'export.csv',
  filters,
  empty,
  onRowClick,
}: {
  columns: DataTableColumn<T>[]
  rows: T[]
  searchPlaceholder?: string
  pageSize?: number
  csvFilename?: string
  filters?: React.ReactNode
  empty?: React.ReactNode
  onRowClick?: (row: T) => void
}) {
  const [query, setQuery] = React.useState('')
  const [sortKey, setSortKey] = React.useState<string | null>(null)
  const [sortDir, setSortDir] = React.useState<'asc' | 'desc'>('asc')
  const [page, setPage] = React.useState(0)

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase()
    const matched =
      q === ''
        ? rows
        : rows.filter((row) =>
            columns.some((col) => col.text?.(row).toLowerCase().includes(q)),
          )
    const sortCol = columns.find((c) => c.key === sortKey && c.sortable)
    if (!sortCol?.sortValue) return matched
    const sorted = [...matched].sort((a, b) => {
      const av = sortCol.sortValue!(a)
      const bv = sortCol.sortValue!(b)
      const cmp = typeof av === 'number' && typeof bv === 'number' ? av - bv : String(av).localeCompare(String(bv))
      return sortDir === 'asc' ? cmp : -cmp
    })
    return sorted
  }, [rows, query, columns, sortKey, sortDir])

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize))
  const safePage = Math.min(page, pageCount - 1)
  const pageRows = filtered.slice(safePage * pageSize, safePage * pageSize + pageSize)

  const exportCsv = React.useCallback(() => {
    const header = columns.map((c) => toCsvCell(c.header)).join(',')
    const lines = filtered.map((row) =>
      columns.map((c) => toCsvCell(c.text?.(row) ?? '')).join(','),
    )
    const blob = new Blob([[header, ...lines].join('\n')], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = csvFilename
    a.click()
    URL.revokeObjectURL(url)
  }, [columns, filtered, csvFilename])

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative w-full sm:max-w-xs">
          <Search className="text-muted-foreground absolute top-1/2 left-2.5 size-4 -translate-y-1/2" aria-hidden="true" />
          <Input
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setPage(0)
            }}
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
            className="pl-8"
          />
        </div>
        {filters}
        <div className="sm:ml-auto">
          <Button type="button" variant="outline" size="sm" onClick={exportCsv} disabled={filtered.length === 0}>
            <Download className="size-4" aria-hidden="true" />
            Export CSV
          </Button>
        </div>
      </div>
      <div className="rounded-xl border">
        <Table>
          <TableHeader className="sticky top-0 bg-card">
            <TableRow>
              {columns.map((col) => {
                const active = sortKey === col.key
                return (
                  <TableHead
                    key={col.key}
                    className={col.className}
                    aria-sort={col.sortable ? (active ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none') : undefined}
                  >
                    {col.sortable ? (
                      <button
                        type="button"
                        className="inline-flex items-center gap-1 font-medium hover:underline"
                        aria-label={`Sort by ${col.header}${active ? (sortDir === 'asc' ? ', currently ascending' : ', currently descending') : ''}`}
                        onClick={() => {
                          if (active) {
                            setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))
                          } else {
                            setSortKey(col.key)
                            setSortDir('asc')
                          }
                        }}
                      >
                        {col.header}
                        {active ? (
                          sortDir === 'asc' ? (
                            <ArrowUp className="size-3" aria-hidden="true" />
                          ) : (
                            <ArrowDown className="size-3" aria-hidden="true" />
                          )
                        ) : (
                          <ArrowUpDown className="size-3 opacity-50" aria-hidden="true" />
                        )}
                      </button>
                    ) : (
                      col.header
                    )}
                  </TableHead>
                )
              })}
            </TableRow>
          </TableHeader>
          <TableBody>
            {pageRows.map((row) => (
              <TableRow
                key={row.id}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                className={cn(onRowClick && 'cursor-pointer')}
              >
                {columns.map((col) => (
                  <TableCell key={col.key} className={col.className}>
                    {col.render(row)}
                  </TableCell>
                ))}
              </TableRow>
            ))}
            {pageRows.length === 0 && (
              <TableRow>
                <TableCell colSpan={columns.length}>
                  {empty ?? <p className="text-muted-foreground py-6 text-center text-sm">No results.</p>}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      {pageCount > 1 && (
        <div className="flex items-center justify-between">
          <p className="text-muted-foreground text-xs tnum" role="status">
            Page {safePage + 1} of {pageCount} · {filtered.length} {filtered.length === 1 ? 'row' : 'rows'}
          </p>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={safePage === 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
            >
              Previous
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={safePage >= pageCount - 1}
              onClick={() => setPage((p) => Math.min(pageCount - 1, p + 1))}
            >
              Next
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
