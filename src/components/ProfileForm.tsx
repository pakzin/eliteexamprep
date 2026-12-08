'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import React from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { updateProfileSchema } from '@/lib/validation'
import { z } from 'zod'

type FormValues = z.infer<typeof updateProfileSchema>

export function ProfileForm({ initialName, initialExamDate }: { initialName: string; initialExamDate: string | null }) {
  const [serverError, setServerError] = React.useState<string | null>(null)
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(updateProfileSchema),
    defaultValues: { name: initialName, examDate: initialExamDate },
  })

  async function onSubmit(values: FormValues) {
    setServerError(null)
    const res = await fetch('/api/app/me', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: values.name, examDate: values.examDate || null }),
    })
    if (!res.ok) {
      const data = await res.json().catch(() => ({}))
      setServerError(data.error ?? 'Could not save.')
      return
    }
    toast.success('Profile saved.')
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="mt-4 max-w-md space-y-4" noValidate>
      <div className="space-y-2">
        <Label htmlFor="name">Name</Label>
        <Input id="name" aria-invalid={!!errors.name} {...register('name')} />
        {errors.name && (
          <p className="text-destructive text-sm" role="alert">
            {errors.name.message}
          </p>
        )}
      </div>
      <div className="space-y-2">
        <Label htmlFor="examDate">Exam date</Label>
        <Input id="examDate" type="date" aria-invalid={!!errors.examDate} {...register('examDate')} />
        <p className="text-muted-foreground text-xs">Used for the countdown on your dashboard.</p>
        {errors.examDate && (
          <p className="text-destructive text-sm" role="alert">
            {errors.examDate.message}
          </p>
        )}
      </div>
      {serverError && (
        <p className="text-destructive text-sm" role="alert">
          {serverError}
        </p>
      )}
      <Button type="submit" loading={isSubmitting}>
        Save profile
      </Button>
    </form>
  )
}
