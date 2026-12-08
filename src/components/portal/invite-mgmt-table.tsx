'use client'

import React from 'react'
import { useRouter } from 'next/navigation'
import { MailOpen } from 'lucide-react'
import { toast } from 'sonner'

import { DataTable, type DataTableColumn } from '@/components/app/DataTable'
import { EmptyState } from '@/components/app/States'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'

export type InviteState = 'pending' | 'accepted' | 'expired'

export interface InviteMgmtRow {
  id: string
  email: string
  role: 'teacher' | 'student'
  className: string | null
  expiresLabel: string
  state: InviteState
}

const STATE_BADGE: Record<InviteState, { variant: 'warning' | 'success' | 'destructive'; label: string }> = {
  pending: { variant: 'warning', label: 'Pending' },
  accepted: { variant: 'success', label: 'Accepted' },
  expired: { variant: 'destructive', label: 'Expired' },
}

/**
 * Invite management table. Resend posts `{ resendInviteId }` to the
 * existing `POST /api/app/invites` route, which issues a fresh
 * 7-day token (it also renews expired invites that were never
 * accepted). Revoke posts `{ revokeInviteId }` to the same route,
 * which deletes the invite (firing the `invite.revoked` audit
 * hook). The list refreshes from the server after either action.
 */
export function InviteMgmtTable({ rows }: { rows: InviteMgmtRow[] }) {
  const router = useRouter()
  const [busyId, setBusyId] = React.useState<string | null>(null)

  async function resend(inviteId: string, email: string) {
    setBusyId(inviteId)
    try {
      const res = await fetch('/api/app/invites', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ resendInviteId: inviteId }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        toast.error(data.error ?? 'Could not resend the invite.')
        return
      }
      toast.success(`Invite resent to ${email}. It expires in 7 days.`)
      router.refresh()
    } catch {
      toast.error('Could not reach the server.')
    } finally {
      setBusyId(null)
    }
  }

  async function revoke(inviteId: string, email: string) {
    setBusyId(inviteId)
    try {
      const res = await fetch('/api/app/invites', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ revokeInviteId: inviteId }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        toast.error(data.error ?? 'Could not revoke the invite.')
        return
      }
      toast.success(`Invite to ${email} revoked.`)
      router.refresh()
    } catch {
      toast.error('Could not reach the server.')
    } finally {
      setBusyId(null)
    }
  }

  const columns: DataTableColumn<InviteMgmtRow>[] = [
    {
      key: 'email',
      header: 'Email',
      render: (row) => <span className="font-medium break-all">{row.email}</span>,
      text: (row) => row.email,
      sortable: true,
      sortValue: (row) => row.email,
    },
    {
      key: 'role',
      header: 'Role',
      render: (row) => (row.role === 'teacher' ? 'Teacher' : 'Student'),
      text: (row) => row.role,
      sortable: true,
      sortValue: (row) => row.role,
    },
    {
      key: 'class',
      header: 'Class',
      render: (row) => row.className ?? '—',
      text: (row) => row.className ?? '',
      sortable: true,
      sortValue: (row) => row.className ?? '',
    },
    {
      key: 'expires',
      header: 'Expires',
      render: (row) => <span className="tnum">{row.expiresLabel}</span>,
      text: (row) => row.expiresLabel,
    },
    {
      key: 'state',
      header: 'Status',
      render: (row) => <Badge variant={STATE_BADGE[row.state].variant}>{STATE_BADGE[row.state].label}</Badge>,
      text: (row) => STATE_BADGE[row.state].label,
      sortable: true,
      sortValue: (row) => row.state,
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (row) =>
        row.state === 'accepted' ? (
          <span className="text-muted-foreground text-sm">—</span>
        ) : (
          <span className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-11"
              disabled={busyId === row.id}
              loading={busyId === row.id}
              onClick={() => void resend(row.id, row.email)}
            >
              Resend
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-11"
              disabled={busyId === row.id}
              loading={busyId === row.id}
              onClick={() => void revoke(row.id, row.email)}
            >
              Revoke
            </Button>
          </span>
        ),
      text: () => '',
    },
  ]

  return (
    <div className="flex flex-col gap-3">
      <DataTable
        columns={columns}
        rows={rows}
        searchPlaceholder="Search invites by email…"
        csvFilename="invites.csv"
        empty={
          <EmptyState
            icon={MailOpen}
            title="No invites yet"
            description="Send an invite to bring a teacher or student into your organization. Invites expire after 7 days and can be resent from here."
          />
        }
      />
      <p className="text-muted-foreground text-sm">
        Revoking an invite deletes it immediately; the invite link stops working. Resending an expired
        invite gives it a fresh 7-day link.
      </p>
    </div>
  )
}
