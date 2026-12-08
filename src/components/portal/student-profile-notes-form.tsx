'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import React from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { InlineError } from '@/components/app/States'
import { teacherNotesSchema, type TeacherNotesInput } from '@/lib/validation'

const teacherNotesFormSchema = teacherNotesSchema

type FormValues = TeacherNotesInput

export function StudentProfileNotesForm({
  studentId,
  initialNotes,
}: {
  studentId: string
  initialNotes: string
}) {
  const [serverError, setServerError] = React.useState<string | null>(null)
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(teacherNotesFormSchema),
    defaultValues: { teacherNotes: initialNotes },
  })

  async function onSubmit(values: FormValues) {
    setServerError(null)
    try {
      const res = await fetch(`/api/app/students/${encodeURIComponent(studentId)}/notes`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ teacherNotes: values.teacherNotes }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        const message = data.error ?? 'Could not save these notes.'
        setServerError(message)
        toast.error(message)
        return
      }
      toast.success('Notes saved.')
    } catch {
      setServerError('Could not reach the server.')
      toast.error('Could not save these notes.')
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-3" noValidate>
      <div className="space-y-2">
        <Label htmlFor="teacher-notes">Private teacher notes</Label>
        <Textarea
          id="teacher-notes"
          rows={5}
          placeholder="Only teachers and org admins in this organisation can see these notes. They are never shown to the student."
          aria-invalid={!!errors.teacherNotes}
          {...register('teacherNotes')}
        />
        <p className="text-muted-foreground text-xs">
          Private to staff in this organisation. Never shown to the student.
        </p>
        {errors.teacherNotes && (
          <p className="text-destructive text-sm" role="alert">
            {errors.teacherNotes.message}
          </p>
        )}
      </div>
      {serverError && <InlineError message={serverError} />}
      <Button type="submit" loading={isSubmitting}>
        Save notes
      </Button>
    </form>
  )
}
