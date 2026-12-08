import { Landmark, TriangleAlert } from 'lucide-react'

import { EmptyState } from '@/components/app/States'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { formatDate } from '@/lib/format-date'

export interface SeatsGrantRow {
  id: string
  label: string
  seatLimit: number
  startDate: string
  endDate: string
  /** Live = active and in date (from getLiveGrants); otherwise expired, not yet started, or inactive. */
  status: 'active' | 'expired' | 'not-started' | 'inactive'
}

const DAY_MS = 24 * 60 * 60 * 1000

/**
 * Seats panel: seats used (active students only, from
 * `countSeatsUsed`) against each grant's seat limit, with a
 * warning at 90%+ usage and a warning when a live grant expires
 * within 14 days. All numbers come from the server page via
 * `getLiveGrants` / `countSeatsUsed` in `src/lib/grants.ts`; this
 * component only presents them. The per-grant "used" figure is the
 * organization-wide active-student count, matching the portal
 * home's grant lines — seats are org-wide, not per grant.
 */
export function SeatsPanel({ grants, seatsUsed }: { grants: SeatsGrantRow[]; seatsUsed: number }) {
  if (grants.length === 0) {
    return (
      <EmptyState
        icon={Landmark}
        title="No exam access yet"
        description="The super admin grants exam access from the admin panel. Students can only practise exams their organization has access to."
      />
    )
  }

  const live = grants.filter((g) => g.status === 'active')
  const bindingLimit = live.length > 0 ? Math.min(...live.map((g) => g.seatLimit)) : null
  const now = Date.now()

  return (
    <div className="flex flex-col gap-4">
      <p className="text-muted-foreground text-sm tnum">
        {seatsUsed} active student{seatsUsed === 1 ? '' : 's'} in use
        {bindingLimit !== null ? ` · binding seat limit ${bindingLimit} (the smallest live grant)` : ''}
        . Invited students do not hold a seat until they accept.
      </p>
      <ul className="space-y-3">
        {grants.map((grant) => {
          const percent = grant.seatLimit > 0 ? Math.min(100, (seatsUsed / grant.seatLimit) * 100) : 0
          const almostFull = grant.status === 'active' && percent >= 90
          const daysLeft = Math.ceil((new Date(grant.endDate).getTime() - now) / DAY_MS)
          const expiringSoon = grant.status === 'active' && daysLeft <= 14
          const seatsLeft = Math.max(0, grant.seatLimit - seatsUsed)
          return (
            <li key={grant.id}>
              <Card>
                <CardHeader>
                  <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-base">
                    <span className="min-w-0">{grant.label}</span>
                    <Badge
                      variant={
                        grant.status === 'active'
                          ? almostFull || expiringSoon
                            ? 'warning'
                            : 'success'
                          : grant.status === 'expired'
                            ? 'destructive'
                            : 'secondary'
                      }
                    >
                      {grant.status === 'active'
                        ? 'Active'
                        : grant.status === 'expired'
                          ? 'Expired'
                          : grant.status === 'not-started'
                            ? 'Not yet started'
                            : 'Inactive'}
                    </Badge>
                  </CardTitle>
                </CardHeader>
                <CardContent className="flex flex-col gap-3">
                  <div>
                    <p className="text-sm tnum">
                      {seatsUsed} / {grant.seatLimit} seats used
                      {grant.status === 'active' ? ` · ${seatsLeft} left` : ''}
                    </p>
                    <Progress
                      className="mt-2"
                      value={percent}
                      aria-label={`${seatsUsed} of ${grant.seatLimit} seats used for ${grant.label}`}
                    />
                  </div>
                  <p className="text-muted-foreground text-sm tnum">
                    {formatDate(grant.startDate)} – {formatDate(grant.endDate)}
                    {grant.status === 'active' ? ` · expires in ${daysLeft} day${daysLeft === 1 ? '' : 's'}` : ''}
                  </p>
                  {almostFull && (
                    <p className="flex items-start gap-2 rounded-md border border-warning/50 bg-warning/10 px-3 py-2 text-sm" role="alert">
                      <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                      Almost full: {seatsLeft} seat{seatsLeft === 1 ? '' : 's'} left on this grant. New student
                      invites will be blocked once the limit is reached.
                    </p>
                  )}
                  {expiringSoon && (
                    <p className="flex items-start gap-2 rounded-md border border-warning/50 bg-warning/10 px-3 py-2 text-sm" role="alert">
                      <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                      This grant expires in {daysLeft} day{daysLeft === 1 ? '' : 's'} ({formatDate(grant.endDate)}).
                      Contact Elite Exam Prep to renew before students lose access.
                    </p>
                  )}
                </CardContent>
              </Card>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
