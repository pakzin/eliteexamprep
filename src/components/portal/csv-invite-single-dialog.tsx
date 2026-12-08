'use client'

import React from 'react'
import { Plus } from 'lucide-react'

import { InviteForm } from '@/components/InviteForms'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'

/**
 * Single-student invite in a Dialog, composing the existing
 * InviteForm (unchanged). Teachers see the same form; the server
 * enforces who may invite.
 */
export function CsvInviteSingleDialog({ classes }: { classes: { id: string; name: string }[] }) {
  const [open, setOpen] = React.useState(false)
  return (
    <>
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>
        <Plus className="size-4" aria-hidden="true" />
        Invite one student
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Invite one student</DialogTitle>
            <DialogDescription>
              Send a single invite by email. For several students, use the CSV wizard below.
            </DialogDescription>
          </DialogHeader>
          <InviteForm role="student" classes={classes} />
        </DialogContent>
      </Dialog>
    </>
  )
}
