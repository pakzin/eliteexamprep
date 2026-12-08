'use client'

import React from 'react'
import { useRouter } from 'next/navigation'
import { Plus } from 'lucide-react'

import { AssignmentForm } from '@/components/AssignmentForm'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'

interface ClassOption {
  id: string
  name: string
}

interface TopicOption {
  id: string
  name: string
  subjectName: string
}

interface StudyOption {
  id: string
  title: string
  kind: string
}

/**
 * "New assignment" button + the create form in a Dialog.
 *
 * Pre-fill contract (from the heatmap column header and the class
 * page): `/portal/assignments?new=1&classId=<id>&topicId=<id>` opens
 * this Dialog with that class selected and that topic checked. The
 * page validates both ids against the staff member's own classes /
 * topics before passing them here; an unknown id is ignored and the
 * form opens with its ordinary defaults. Closing the Dialog strips
 * the query params so a refresh does not reopen it.
 *
 * Keyboard: the trigger is a native button (Tab / Enter / Space);
 * Radix Dialog traps focus, Escape closes, and the Radix Select and
 * RadioGroup inside the form keep their own keyboard support. The
 * form submits on Enter from a text/date field; the submit button is
 * a native submit button.
 */
export function AssignmentCreateDialog({
  classes,
  topics,
  studyItems,
  defaultOpen = false,
  initialClassId,
  initialTopicId,
}: {
  classes: ClassOption[]
  topics: TopicOption[]
  studyItems: StudyOption[]
  defaultOpen?: boolean
  initialClassId?: string
  initialTopicId?: string
}) {
  const router = useRouter()
  const [open, setOpen] = React.useState(defaultOpen)

  const prefilledClass = classes.find((c) => c.id === initialClassId)
  const prefilledTopic = topics.find((t) => t.id === initialTopicId)

  function handleOpenChange(next: boolean) {
    setOpen(next)
    if (!next) router.replace('/portal/assignments')
  }

  function handleCreated() {
    setOpen(false)
    router.replace('/portal/assignments')
  }

  return (
    <>
      <Button type="button" onClick={() => setOpen(true)}>
        <Plus aria-hidden="true" />
        New assignment
      </Button>
      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Create assignment</DialogTitle>
            <DialogDescription>
              Set topic practice, a quiz or a study item for a class, with a due date.
            </DialogDescription>
          </DialogHeader>
          {prefilledClass || prefilledTopic ? (
            <p className="text-muted-foreground -mt-2 text-sm">
              Pre-filled
              {prefilledClass ? `: ${prefilledClass.name}` : ''}
              {prefilledTopic ? `${prefilledClass ? ' · ' : ': '}${prefilledTopic.name}` : ''}
              {prefilledTopic?.subjectName ? ` (${prefilledTopic.subjectName})` : ''}.
            </p>
          ) : null}
          <AssignmentForm
            key={`${initialClassId ?? ''}|${initialTopicId ?? ''}`}
            classes={classes}
            topics={topics}
            studyItems={studyItems}
            initialClassId={initialClassId}
            initialTopicId={initialTopicId}
            onCreated={handleCreated}
          />
        </DialogContent>
      </Dialog>
    </>
  )
}
