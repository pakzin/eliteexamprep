import Link from 'next/link'

import { MasteryBadge } from '@/components/MasteryBadge'
import { buttonVariants } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { formatDate } from '@/lib/format-date'
import { cn } from '@/lib/utils'
import type { MasteryLabel } from '@/lib/mastery'

export function TopicTile({
  topicId,
  topicName,
  subjectName,
  label,
  mastery,
  attemptCount,
  lastPractised,
  unlockText,
}: {
  topicId: string
  topicName: string
  subjectName?: string
  label: MasteryLabel
  mastery: number | null
  attemptCount: number
  lastPractised?: string | Date | null
  /** Shown for insufficient-data topics, e.g. "Answer 2 more to unlock mastery". */
  unlockText?: string
}) {
  return (
    <Card className="gap-3 py-5">
      <CardContent className="flex flex-col gap-2">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{topicName}</p>
            {subjectName && <p className="text-muted-foreground text-xs">{subjectName}</p>}
          </div>
          <MasteryBadge label={label} />
        </div>
        <p className="text-muted-foreground text-xs tnum">
          {attemptCount} {attemptCount === 1 ? 'attempt' : 'attempts'}
          {mastery !== null ? ` · ${Math.round(mastery * 100)}% mastery` : ''}
          {lastPractised ? ` · last practised ${formatDate(lastPractised)}` : ''}
        </p>
        {unlockText && <p className="text-xs font-medium">{unlockText}</p>}
        <div>
          {/* Plain Link + buttonVariants: Button asChild (Radix Slot) throws
              "Slot failed to slot onto its children" during the server
              render of this tile — see the Phase 1 Slot-crash note. */}
          <Link
            href={`/app/practice/new?topics=${encodeURIComponent(topicId)}`}
            className={cn(
              buttonVariants({ size: 'sm', variant: label === 'Insufficient data' ? 'default' : 'outline' }),
            )}
          >
            {label === 'Insufficient data' ? 'Start practising' : 'Practise this topic'}
          </Link>
        </div>
      </CardContent>
    </Card>
  )
}
