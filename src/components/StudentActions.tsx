'use client'

import React from 'react'
import { toast } from 'sonner'

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'

export function StudentRowActions({ studentId, status }: { studentId: string; status: string }) {
  const [busy, setBusy] = React.useState(false)
  const suspending = status !== 'suspended'

  async function setStatus(next: 'active' | 'suspended') {
    setBusy(true)
    try {
      const res = await fetch(`/api/app/users/${studentId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: next }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        toast.error(data.error ?? 'Could not update this student.')
        return
      }
      toast.success(next === 'active' ? 'Student reactivated.' : 'Student suspended.')
    } catch {
      toast.error('Could not reach the server.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button type="button" variant="outline" size="sm" disabled={busy}>
          {suspending ? 'Suspend' : 'Reactivate'}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{suspending ? 'Suspend this student?' : 'Reactivate this student?'}</AlertDialogTitle>
          <AlertDialogDescription>
            {suspending
              ? 'The student will not be able to sign in until reactivated. Their attempts and progress are kept.'
              : 'The student will be able to sign in again.'}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={() => void setStatus(suspending ? 'suspended' : 'active')}>
            {suspending ? 'Suspend student' : 'Reactivate student'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

export function ResendInviteButton({ inviteId }: { inviteId: string }) {
  const [done, setDone] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      disabled={busy || done}
      loading={busy}
      onClick={async () => {
        setBusy(true)
        try {
          const res = await fetch('/api/app/invites', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ resendInviteId: inviteId }),
          })
          if (res.ok) {
            setDone(true)
            toast.success('Invite resent.')
          } else {
            toast.error('Could not resend the invite.')
          }
        } catch {
          toast.error('Could not reach the server.')
        } finally {
          setBusy(false)
        }
      }}
    >
      {done ? 'Resent' : 'Resend invite'}
    </Button>
  )
}
