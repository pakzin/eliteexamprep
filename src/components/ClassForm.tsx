'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import { useRouter } from 'next/navigation'
import React from 'react'
import { Controller, useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'

import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { createClassSchema } from '@/lib/validation'

type FormValues = z.input<typeof createClassSchema>

export function ClassForm({
  teachers,
  grants,
  organizationId,
}: {
  teachers: { id: string; name: string }[]
  grants: { id: string; label: string }[]
  organizationId: string
}) {
  const router = useRouter()
  const [serverError, setServerError] = React.useState<string | null>(null)
  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(createClassSchema),
    defaultValues: { name: '', teacherIds: [], examAccessId: undefined },
  })

  async function onSubmit(values: FormValues) {
    setServerError(null)
    try {
      // Classes are created through the Payload REST API, whose
      // collection access limits creation to the caller's own org.
      const res = await fetch('/api/classes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          organization: organizationId,
          name: values.name,
          teachers: values.teacherIds,
          examAccess: values.examAccessId || null,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setServerError(data?.errors?.[0]?.message ?? data?.message ?? 'Could not create the class.')
        return
      }
      toast.success(`Class "${values.name}" created.`)
      reset({ name: '', teacherIds: [], examAccessId: undefined })
      router.refresh()
    } catch {
      setServerError('Could not reach the server.')
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Create a class</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-3" noValidate>
          <div className="space-y-2">
            <Label htmlFor="class-name">Class name</Label>
            <Input id="class-name" aria-invalid={!!errors.name} {...register('name')} />
            {errors.name && (
              <p className="text-destructive text-sm" role="alert">
                {errors.name.message}
              </p>
            )}
          </div>
          {teachers.length > 0 && (
            <fieldset>
              <legend className="text-sm font-medium">Teachers assigned to this class</legend>
              <Controller
                control={control}
                name="teacherIds"
                render={({ field }) => (
                  <div className="mt-1 space-y-1">
                    {teachers.map((t) => (
                      <Label key={t.id} htmlFor={`teacher-${t.id}`} className="flex cursor-pointer items-center gap-2 text-sm font-normal">
                        <Checkbox
                          id={`teacher-${t.id}`}
                          checked={(field.value ?? []).includes(t.id)}
                          onCheckedChange={(v) =>
                            field.onChange(v ? [...(field.value ?? []), t.id] : (field.value ?? []).filter((x: string) => x !== t.id))
                          }
                        />
                        {t.name}
                      </Label>
                    ))}
                  </div>
                )}
              />
            </fieldset>
          )}
          {grants.length > 0 && (
            <div className="space-y-2">
              <Label htmlFor="grant">Linked exam access</Label>
              <Controller
                control={control}
                name="examAccessId"
                render={({ field }) => (
                  <Select value={field.value ?? '__none'} onValueChange={(v) => field.onChange(v === '__none' ? undefined : v)}>
                    <SelectTrigger id="grant" className="w-full">
                      <SelectValue placeholder="None" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none">None</SelectItem>
                      {grants.map((g) => (
                        <SelectItem key={g.id} value={g.id}>
                          {g.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </div>
          )}
          {serverError && (
            <p className="text-destructive text-sm" role="alert">
              {serverError}
            </p>
          )}
          <Button type="submit" loading={isSubmitting}>
            Create class
          </Button>
        </form>
      </CardContent>
    </Card>
  )
}
