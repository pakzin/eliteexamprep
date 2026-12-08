'use client'

import React from 'react'
import { useRouter } from 'next/navigation'
import { Plus } from 'lucide-react'

import { CsvInviteForm, InviteForm } from '@/components/InviteForms'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Separator } from '@/components/ui/separator'

/**
 * "Invite someone" button + the shared single-invite forms in a
 * Dialog. The forms themselves are the shared `InviteForms.tsx`
 * components (not edited here): they post to the existing
 * `POST /api/app/invites` route. Closing the Dialog refreshes
 * the page from the server so a newly sent invite appears in
 * the management table without a manual reload.
 *
 * Keyboard: the trigger is a native button; Radix Dialog traps
 * focus and Escape closes it; the forms keep their own labelled
 * fields and submit buttons.
 */
export function InviteMgmtCreateDialog({
  classes,
  canInviteTeacher,
}: {
  classes: { id: string; name: string }[]
  canInviteTeacher: boolean
}) {
  const router = useRouter()
  const [open, setOpen] = React.useState(false)

  function handleOpenChange(next: boolean) {
    setOpen(next)
    if (!next) router.refresh()
  }

  return (
    <>
      <Button type="button" onClick={() => setOpen(true)}>
        <Plus aria-hidden="true" />
        Invite someone
      </Button>
      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Invite someone</DialogTitle>
            <DialogDescription>
              Invites expire after 7 days. The person sets their own password when they accept.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            <InviteForm role="student" classes={classes} />
            {canInviteTeacher ? (
              <>
                <Separator />
                <InviteForm role="teacher" classes={classes} />
              </>
            ) : (
              <p className="text-muted-foreground text-sm">
                Only an orgAdmin of an institute can invite teachers.
              </p>
            )}
            <Separator />
            <CsvInviteForm />
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
