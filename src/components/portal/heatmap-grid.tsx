'use client'

import Link from 'next/link'
import React from 'react'
import { CheckCircle2, Inbox, XCircle } from 'lucide-react'

import { MathText } from '@/components/MathText'
import { formatDateTime } from '@/lib/format-date'
import { cn } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'
import { EmptyState } from '@/components/app/States'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'

/** One row of the class heatmap, as returned by loadPortalReport. */
export interface HeatmapStudent {
  id: string
  name: string
  email: string
  attempts: number
  accuracy: number | null
  perTopic: {
    topicId: string
    topicName: string
    subjectName: string
    mastery: number | null
    attemptCount: number
    label: string
  }[]
}

export interface HeatmapTopic {
  id: string
  name: string
  subjectName: string
}

export interface HeatmapAttempt {
  id: string
  questionText: string
  response: string
  isCorrect: boolean
  attemptedAt: string
}

/**
 * Cell colours: colour AND a percentage (or a dash) — never colour
 * alone. Translucent palette fills keep the cells readable in dark
 * mode too; surfaces themselves use theme tokens (bg-card / bg-muted).
 */
const CELL_STYLES: Record<string, string> = {
  'Insufficient data': 'bg-muted text-muted-foreground',
  Weak: 'bg-red-500/15 text-red-700 dark:text-red-300',
  // Amber-800 (not 700) in light mode: 700 on the amber tint is
  // 4.48:1, just under WCAG AA 4.5:1 for the cell text; 800 is 6.32:1.
  Developing: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
  Secure: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
}

export function HeatmapGrid({
  students,
  topics,
  classId,
  detailAttempts,
}: {
  students: HeatmapStudent[]
  topics: HeatmapTopic[]
  classId: string
  /** Attempts grouped by `${studentId}:${topicId}`, most recent first, capped per cell. */
  detailAttempts: Record<string, HeatmapAttempt[]>
}) {
  const [selected, setSelected] = React.useState<{ studentId: string; topicId: string } | null>(null)

  const selectedStudent = selected ? students.find((s) => s.id === selected.studentId) : undefined
  const selectedTopic = selected ? topics.find((t) => t.id === selected.topicId) : undefined
  const selectedAttempts = selected ? (detailAttempts[`${selected.studentId}:${selected.topicId}`] ?? []) : []
  const sheetOpen = selected !== null

  return (
    <div>
      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full min-w-[720px] border-separate border-spacing-0 text-left text-sm">
          <caption className="sr-only">
            Class mastery heatmap: one row per student, one column per topic. Each cell shows the mastery
            percentage and band, or no data when the student has fewer than 3 attempts on the topic.
          </caption>
          <thead>
            <tr>
              <th scope="col" className="bg-card sticky left-0 z-10 min-w-[180px] border-b px-3 py-2 font-medium">
                Student
              </th>
              {topics.map((topic) => (
                <th scope="col" key={topic.id} className="bg-card min-w-[110px] border-b px-1 py-2 align-top">
                  <span className="block px-1 font-medium">{topic.name}</span>
                  {topic.subjectName ? (
                    <span className="text-muted-foreground block px-1 text-xs font-normal">{topic.subjectName}</span>
                  ) : null}
                  <Link
                    href={`/portal/assignments?new=1&classId=${encodeURIComponent(classId)}&topicId=${encodeURIComponent(topic.id)}`}
                    className="text-primary mt-1 inline-block px-1 text-xs font-medium underline-offset-2 hover:underline"
                  >
                    Assign this topic
                  </Link>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {students.map((row) => (
              <tr key={row.id} className="border-b">
                <th scope="row" className="bg-card sticky left-0 z-10 border-b px-3 py-2 text-left font-normal">
                  <Link href={`/portal/students/${row.id}`} className="font-medium underline-offset-2 hover:underline">
                    {row.name}
                  </Link>
                  <span className="text-muted-foreground block text-xs tnum">
                    {row.attempts} {row.attempts === 1 ? 'attempt' : 'attempts'}
                    {row.accuracy === null ? '' : ` · ${Math.round(row.accuracy * 100)}% accuracy`}
                  </span>
                </th>
                {row.perTopic.map((cell) => {
                  const insufficient = cell.attemptCount < 3 || cell.mastery === null
                  const label = insufficient ? 'Insufficient data' : cell.label
                  return (
                    <td key={cell.topicId} className="border-b px-1 py-1">
                      <button
                        type="button"
                        onClick={() => setSelected({ studentId: row.id, topicId: cell.topicId })}
                        aria-label={`${row.name}, ${cell.topicName}: ${label}, ${cell.attemptCount} attempts. View attempts.`}
                        className={cn(
                          'block min-h-[44px] w-full rounded-md px-2 py-2 text-center font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                          CELL_STYLES[label] ?? CELL_STYLES['Insufficient data'],
                        )}
                      >
                        {insufficient ? '—' : `${Math.round((cell.mastery ?? 0) * 100)}%`}
                        <span className="block text-[11px] font-normal">
                          {insufficient ? 'No data' : label} · {cell.attemptCount}
                        </span>
                      </button>
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Sheet
        open={sheetOpen}
        onOpenChange={(open) => {
          if (!open) setSelected(null)
        }}
      >
        <SheetContent className="overflow-y-auto">
          <SheetHeader>
            <SheetTitle>
              {selectedStudent?.name ?? 'Student'}
              {selectedTopic ? ` — ${selectedTopic.name}` : ''}
            </SheetTitle>
            <SheetDescription>
              {selectedTopic?.subjectName ? `${selectedTopic.subjectName} · ` : ''}
              {selectedAttempts.length} {selectedAttempts.length === 1 ? 'attempt' : 'attempts'} on this topic, most recent first.
            </SheetDescription>
          </SheetHeader>
          <div className="px-4 pb-4">
            {selectedAttempts.length === 0 ? (
              <EmptyState
                icon={Inbox}
                title="No attempts on this topic yet"
                description="This student has not answered a question on this topic."
              />
            ) : (
              <ul className="space-y-3">
                {selectedAttempts.map((attempt) => (
                  <li key={attempt.id} className="rounded-lg border px-4 py-3">
                    <MathText text={attempt.questionText} />
                    <p className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                      {attempt.isCorrect ? (
                        <Badge variant="success">
                          <CheckCircle2 aria-hidden="true" /> Correct
                        </Badge>
                      ) : (
                        <Badge variant="destructive">
                          <XCircle aria-hidden="true" /> Incorrect
                        </Badge>
                      )}
                      <span className="text-muted-foreground">{formatDateTime(attempt.attemptedAt)}</span>
                    </p>
                    <p className="mt-1 text-sm">
                      <span className="text-muted-foreground">Answer: </span>
                      <MathText text={attempt.response} />
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </SheetContent>
      </Sheet>
    </div>
  )
}
