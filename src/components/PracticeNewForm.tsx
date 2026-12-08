'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import React from 'react'
import { useRouter } from 'next/navigation'
import { Controller, useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'

import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { cn } from '@/lib/utils'

/** The setup form's own schema (no length transform — the submit handler passes the string through). */
const formSchema = z.object({
  subjectId: z.string().min(1, 'Choose a subject.'),
  topicIds: z.array(z.string().min(1)).min(1, 'Choose at least one topic.').max(20),
  length: z.enum(['5', '10', '20']),
  mode: z.enum(['practice', 'timed', 'review']),
})
type FormValues = z.infer<typeof formSchema>

interface SubjectOption {
  id: string
  name: string
  topics: { id: string; name: string }[]
}

export function PracticeNewForm({
  subjects,
  preselectedTopicIds = [],
  reviewBySubject,
}: {
  subjects: SubjectOption[]
  preselectedTopicIds?: string[]
  reviewBySubject: { subjectId: string; subjectName: string; due: number }[]
}) {
  const router = useRouter()
  const [submitting, setSubmitting] = React.useState(false)

  const initialSubjectId = React.useMemo(() => {
    if (preselectedTopicIds.length > 0) {
      const owner = subjects.find((s) => s.topics.some((t) => preselectedTopicIds.includes(t.id)))
      if (owner) return owner.id
    }
    return subjects[0]?.id ?? ''
  }, [subjects, preselectedTopicIds])

  const {
    control,
    handleSubmit,
    watch,
    setValue,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      subjectId: initialSubjectId,
      topicIds: preselectedTopicIds,
      length: '10',
      mode: 'practice',
    },
  })

  const subjectId = watch('subjectId')
  const subject = subjects.find((s) => s.id === subjectId)

  async function start(selectedMode: 'practice' | 'timed' | 'review', topics: string[], len: string, subject: string) {
    setSubmitting(true)
    try {
      const res = await fetch('/api/app/sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subjectId: subject, topicIds: topics, length: len, mode: selectedMode }),
      })
      const data = await res.json()
      if (!res.ok) {
        toast.error(data.error ?? 'Could not start a session.')
        return
      }
      if (data.shortfallMessage) toast.info(data.shortfallMessage)
      router.push(`/app/practice/session/${data.sessionId}`)
    } catch {
      toast.error('Could not reach the server. Try again.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div>
      {reviewBySubject.length > 0 && (
        <Card className="bg-primary/5 mb-6 border-primary/20">
          <CardContent>
            <p className="font-medium">
              {reviewBySubject.reduce((n, s) => n + s.due, 0)} question
              {reviewBySubject.reduce((n, s) => n + s.due, 0) === 1 ? '' : 's'} due for review
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {reviewBySubject.map((s) => (
                <Button
                  key={s.subjectId}
                  type="button"
                  disabled={submitting}
                  loading={submitting}
                  onClick={() => {
                    const topics = subjects.find((x) => x.id === s.subjectId)?.topics.map((t) => t.id) ?? []
                    void start('review', topics, '10', s.subjectId)
                  }}
                >
                  Review {s.subjectName} ({s.due} due)
                </Button>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      <form
        onSubmit={handleSubmit((values) => {
          // Review sessions draw from every topic in the subject —
          // the server keeps only the questions actually due.
          const topics =
            values.mode === 'review' ? (subjects.find((s) => s.id === values.subjectId)?.topics.map((t) => t.id) ?? []) : values.topicIds
          return void start(values.mode, topics, values.length, values.subjectId)
        })}
        className="space-y-6"
        noValidate
      >
        <div className="space-y-2">
          <Label htmlFor="subject">Subject</Label>
          <Controller
            control={control}
            name="subjectId"
            render={({ field }) => (
              <Select
                value={field.value}
                onValueChange={(v) => {
                  field.onChange(v)
                  setValue('topicIds', [])
                }}
              >
                <SelectTrigger id="subject" className="w-full max-w-md">
                  <SelectValue placeholder="Choose a subject" />
                </SelectTrigger>
                <SelectContent>
                  {subjects.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
          {errors.subjectId && (
            <p className="text-destructive text-sm" role="alert">
              {errors.subjectId.message}
            </p>
          )}
        </div>

        <fieldset>
          <legend className="text-sm font-medium">Topics (choose one or more)</legend>
          <Controller
            control={control}
            name="topicIds"
            render={({ field }) => (
              <div className="mt-2 flex flex-wrap gap-2">
                {(subject?.topics ?? []).map((t) => {
                  const checked = field.value.includes(t.id)
                  return (
                    <Label
                      key={t.id}
                      htmlFor={`topic-${t.id}`}
                      className={cn(
                        'flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm',
                        checked && 'border-primary bg-primary/5',
                      )}
                    >
                      <Checkbox
                        id={`topic-${t.id}`}
                        checked={checked}
                        onCheckedChange={(v) => {
                          field.onChange(v ? [...field.value, t.id] : field.value.filter((x: string) => x !== t.id))
                        }}
                      />
                      {t.name}
                    </Label>
                  )
                })}
              </div>
            )}
          />
          {(subject?.topics ?? []).length === 0 && (
            <p className="text-muted-foreground mt-2 text-sm">No topics in this subject yet.</p>
          )}
          {errors.topicIds && (
            <p className="text-destructive mt-2 text-sm" role="alert">
              {errors.topicIds.message}
            </p>
          )}
        </fieldset>

        <fieldset>
          <legend className="text-sm font-medium">Length</legend>
          <Controller
            control={control}
            name="length"
            render={({ field }) => (
              <RadioGroup
                value={field.value}
                onValueChange={field.onChange}
                className="mt-2 flex flex-wrap gap-2"
                aria-label="Session length"
              >
                {(['5', '10', '20'] as const).map((n) => (
                  <Label
                    key={n}
                    htmlFor={`length-${n}`}
                    className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm"
                  >
                    <RadioGroupItem id={`length-${n}`} value={n} />
                    {n} questions
                  </Label>
                ))}
              </RadioGroup>
            )}
          />
        </fieldset>

        <fieldset>
          <legend className="text-sm font-medium">Mode</legend>
          <Controller
            control={control}
            name="mode"
            render={({ field }) => (
              <RadioGroup
                value={field.value}
                onValueChange={field.onChange}
                className="mt-2 flex flex-wrap gap-2"
                aria-label="Session mode"
              >
                <Label
                  htmlFor="mode-practice"
                  className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm"
                >
                  <RadioGroupItem id="mode-practice" value="practice" />
                  Practice (hints on)
                </Label>
                <Label
                  htmlFor="mode-timed"
                  className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm"
                >
                  <RadioGroupItem id="mode-timed" value="timed" />
                  Timed (no hints, 1.2 min per mark)
                </Label>
                <Label
                  htmlFor="mode-review"
                  className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm"
                >
                  <RadioGroupItem id="mode-review" value="review" />
                  Review (questions due for spaced review)
                </Label>
              </RadioGroup>
            )}
          />
        </fieldset>

        <Button type="submit" loading={submitting} size="lg">
          Start practice
        </Button>
      </form>
    </div>
  )
}
