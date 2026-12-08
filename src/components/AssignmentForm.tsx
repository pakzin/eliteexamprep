'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import React from 'react'
import { useRouter } from 'next/navigation'
import { Controller, useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'

import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { createAssignmentSchema } from '@/lib/validation'
import { cn } from '@/lib/utils'

type FormValues = z.input<typeof createAssignmentSchema>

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

const TYPE_OPTIONS = [
  ['topicPractice', 'Topic practice'],
  ['quiz', 'Quiz'],
  ['studyItem', 'Study item'],
] as const

export function AssignmentForm({
  classes,
  topics,
  studyItems,
  initialClassId,
  initialTopicId,
  onCreated,
}: {
  classes: ClassOption[]
  topics: TopicOption[]
  studyItems: StudyOption[]
  /** Pre-fill from `?new=1&classId=…&topicId=…`; unknown ids are ignored. */
  initialClassId?: string
  initialTopicId?: string
  /** Called after a successful create (the Dialog closes on this). */
  onCreated?: () => void
}) {
  const router = useRouter()
  const [serverError, setServerError] = React.useState<string | null>(null)
  const validInitialClassId =
    initialClassId && classes.some((c) => c.id === initialClassId) ? initialClassId : undefined
  const validInitialTopicIds =
    initialTopicId && topics.some((t) => t.id === initialTopicId) ? [initialTopicId] : []
  const defaultValues = {
    classId: validInitialClassId ?? classes[0]?.id ?? '',
    title: '',
    type: 'topicPractice' as const,
    topicIds: validInitialTopicIds,
    questionCount: 10,
    dueAt: '',
  }
  const {
    register,
    control,
    handleSubmit,
    watch,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(createAssignmentSchema),
    defaultValues,
  })
  const type = watch('type')
  const quizzes = studyItems.filter((s) => s.kind === 'quiz')
  const items = studyItems.filter((s) => s.kind !== 'quiz')

  async function onSubmit(values: FormValues) {
    setServerError(null)
    try {
      const res = await fetch('/api/app/assignments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...values,
          quizId: values.quizId || undefined,
          studyItemId: values.studyItemId || undefined,
        }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) {
        const message = data?.error ?? 'Could not create the assignment.'
        setServerError(message)
        toast.error(message)
        return
      }
      toast.success(`Assignment "${values.title}" created.`)
      reset(defaultValues)
      router.refresh()
      onCreated?.()
    } catch {
      setServerError('Could not reach the server.')
      toast.error('Could not reach the server.')
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          <div className="space-y-2">
            <Label htmlFor="assignment-class">Class</Label>
            <Controller
              control={control}
              name="classId"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="assignment-class" className="w-full max-w-md">
                    <SelectValue placeholder="Choose a class" />
                  </SelectTrigger>
                  <SelectContent>
                    {classes.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
            {errors.classId && (
              <p className="text-destructive text-sm" role="alert">
                {errors.classId.message}
              </p>
            )}
          </div>
          <div className="space-y-2">
            <Label htmlFor="assignment-title">Title</Label>
            <Input id="assignment-title" maxLength={120} className="max-w-md" aria-invalid={!!errors.title} {...register('title')} />
            {errors.title && (
              <p className="text-destructive text-sm" role="alert">
                {errors.title.message}
              </p>
            )}
          </div>
          <fieldset>
            <legend className="text-sm font-medium">Type</legend>
            <Controller
              control={control}
              name="type"
              render={({ field }) => (
                <RadioGroup value={field.value} onValueChange={field.onChange} className="mt-2 flex flex-wrap gap-2" aria-label="Assignment type">
                  {TYPE_OPTIONS.map(([value, label]) => (
                    <Label
                      key={value}
                      htmlFor={`assign-type-${value}`}
                      className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm"
                    >
                      <RadioGroupItem id={`assign-type-${value}`} value={value} />
                      {label}
                    </Label>
                  ))}
                </RadioGroup>
              )}
            />
          </fieldset>
          {type === 'topicPractice' && (
            <fieldset>
              <legend className="text-sm font-medium">Topics</legend>
              <Controller
                control={control}
                name="topicIds"
                render={({ field }) => (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {topics.map((t) => {
                      const checked = (field.value ?? []).includes(t.id)
                      return (
                        <Label
                          key={t.id}
                          htmlFor={`assign-topic-${t.id}`}
                          className={cn(
                            'flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm',
                            checked && 'border-primary bg-primary/5',
                          )}
                        >
                          <Checkbox
                            id={`assign-topic-${t.id}`}
                            checked={checked}
                            onCheckedChange={(v) =>
                              field.onChange(
                                v ? [...(field.value ?? []), t.id] : (field.value ?? []).filter((x: string) => x !== t.id),
                              )
                            }
                          />
                          {t.name} {t.subjectName ? `· ${t.subjectName}` : ''}
                        </Label>
                      )
                    })}
                  </div>
                )}
              />
              <div className="mt-3 space-y-2">
                <Label htmlFor="assignment-count">Questions per session</Label>
                <Input id="assignment-count" type="number" min={1} max={50} className="w-24" {...register('questionCount')} />
                {errors.questionCount && (
                  <p className="text-destructive text-sm" role="alert">
                    {errors.questionCount.message}
                  </p>
                )}
              </div>
            </fieldset>
          )}
          {type === 'quiz' && (
            <div className="space-y-2">
              <Label htmlFor="assignment-quiz">Quiz</Label>
              <Controller
                control={control}
                name="quizId"
                render={({ field }) => (
                  <Select value={field.value ?? ''} onValueChange={(v) => field.onChange(v || undefined)}>
                    <SelectTrigger id="assignment-quiz" className="w-full max-w-md">
                      <SelectValue placeholder="Choose a quiz…" />
                    </SelectTrigger>
                    <SelectContent>
                      {quizzes.map((q) => (
                        <SelectItem key={q.id} value={q.id}>
                          {q.title}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </div>
          )}
          {type === 'studyItem' && (
            <div className="space-y-2">
              <Label htmlFor="assignment-study">Study item</Label>
              <Controller
                control={control}
                name="studyItemId"
                render={({ field }) => (
                  <Select value={field.value ?? ''} onValueChange={(v) => field.onChange(v || undefined)}>
                    <SelectTrigger id="assignment-study" className="w-full max-w-md">
                      <SelectValue placeholder="Choose a lecture or notes item…" />
                    </SelectTrigger>
                    <SelectContent>
                      {items.map((q) => (
                        <SelectItem key={q.id} value={q.id}>
                          {q.title} ({q.kind})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </div>
          )}
          <div className="space-y-2">
            <Label htmlFor="assignment-due">Due date</Label>
            <Input id="assignment-due" type="date" className="w-auto" aria-invalid={!!errors.dueAt} {...register('dueAt')} />
            {errors.dueAt && (
              <p className="text-destructive text-sm" role="alert">
                {errors.dueAt.message}
              </p>
            )}
          </div>
          {serverError && (
            <p className="text-destructive text-sm" role="alert">
              {serverError}
            </p>
          )}
          <Button type="submit" loading={isSubmitting}>
            Create assignment
          </Button>
    </form>
  )
}
