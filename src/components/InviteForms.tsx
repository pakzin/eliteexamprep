'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import React from 'react'
import { Controller, useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'

import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { inviteSchema } from '@/lib/validation'

const formSchema = inviteSchema
type FormValues = z.infer<typeof formSchema>

export function InviteForm({
  role,
  classes,
}: {
  role: 'teacher' | 'student'
  classes: { id: string; name: string }[]
}) {
  const [message, setMessage] = React.useState<string | null>(null)
  const [devLink, setDevLink] = React.useState<string | null>(null)
  const [serverError, setServerError] = React.useState<string | null>(null)
  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: { role, email: '', classId: undefined },
  })

  async function onSubmit(values: FormValues) {
    setServerError(null)
    setMessage(null)
    try {
      const res = await fetch('/api/app/invites', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...values, classId: values.classId || undefined }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setServerError(data.error ?? 'Could not send the invite.')
        return
      }
      setMessage(`Invite sent to ${values.email}. It expires in 7 days.${data.emailSent === false ? ' Email is not configured locally, so no email was sent.' : ''}`)
      setDevLink(data.acceptUrl ?? null)
      toast.success(`Invite sent to ${values.email}.`)
      reset({ role, email: '', classId: undefined })
    } catch {
      setServerError('Could not reach the server.')
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Invite a {role}</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-3" noValidate>
          <div className="space-y-2">
            <Label htmlFor={`email-${role}`}>Email</Label>
            <Input id={`email-${role}`} type="email" autoComplete="email" aria-invalid={!!errors.email} {...register('email')} />
            {errors.email && (
              <p className="text-destructive text-sm" role="alert">
                {errors.email.message}
              </p>
            )}
          </div>
          {role === 'student' && classes.length > 0 && (
            <div className="space-y-2">
              <Label htmlFor="invite-class">Class</Label>
              <Controller
                control={control}
                name="classId"
                render={({ field }) => (
                  <Select value={field.value ?? '__none'} onValueChange={(v) => field.onChange(v === '__none' ? undefined : v)}>
                    <SelectTrigger id="invite-class" className="w-full">
                      <SelectValue placeholder="No class assigned" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none">No class assigned</SelectItem>
                      {classes.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.name}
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
          {message && <p role="status" className="text-sm text-emerald-700 dark:text-emerald-400">{message}</p>}
          {devLink && (
            <p className="text-muted-foreground text-xs break-all">
              Local dev invite link (Brevo not configured):{' '}
              <a className="text-primary underline" href={devLink}>
                {devLink}
              </a>
            </p>
          )}
          <Button type="submit" loading={isSubmitting}>
            Send invite
          </Button>
        </form>
      </CardContent>
    </Card>
  )
}

export function CsvInviteForm() {
  const [fileName, setFileName] = React.useState('')
  const [result, setResult] = React.useState<{ results: { email: string; ok: boolean; error?: string; acceptUrl?: string }[]; errors: { line: number; message: string }[] } | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState(false)

  async function onFile(file: File) {
    setFileName(file.name)
    setError(null)
    setBusy(true)
    try {
      const csv = await file.text()
      const res = await fetch('/api/app/invites', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ csv }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setError(data.error ?? 'CSV upload failed.')
        return
      }
      setResult(data)
      toast.success('CSV processed.')
    } catch {
      setError('Could not read that file.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Invite students by CSV</CardTitle>
      </CardHeader>
      <CardContent>
        <p className="text-muted-foreground text-sm">
          Columns: name, email, class — one student per line. A header row is optional. A preview step with
          per-row checks is coming to the invite wizard.
        </p>
        <Label htmlFor="csv-file" className="sr-only">
          CSV file
        </Label>
        <Input
          id="csv-file"
          type="file"
          accept=".csv,text/csv"
          disabled={busy}
          className="mt-3"
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) void onFile(f)
          }}
        />
        {fileName && (
          <p className="text-muted-foreground mt-1 text-sm">
            {fileName}
            {busy ? ' — uploading…' : ''}
          </p>
        )}
        {error && (
          <p className="text-destructive mt-2 text-sm" role="alert">
            {error}
          </p>
        )}
        {result && (
          <div className="mt-3 text-sm">
            <p>
              {result.results.filter((r) => r.ok).length} invite(s) sent, {result.results.filter((r) => !r.ok).length} failed.
            </p>
            <ul className="mt-2 space-y-1">
              {result.results
                .filter((r) => r.ok && r.acceptUrl)
                .map((r) => (
                  <li key={r.email} className="text-muted-foreground break-all">
                    {r.email}:{' '}
                    <a className="text-primary underline" href={r.acceptUrl}>
                      {r.acceptUrl}
                    </a>
                  </li>
                ))}
              {result.results
                .filter((r) => !r.ok)
                .map((r) => (
                  <li key={r.email} className="text-destructive">
                    {r.email}: {r.error}
                  </li>
                ))}
              {result.errors.map((e) => (
                <li key={e.line} className="text-destructive">
                  Line {e.line}: {e.message}
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
