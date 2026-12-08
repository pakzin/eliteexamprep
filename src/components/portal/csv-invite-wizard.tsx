'use client'

import React from 'react'
import { CheckCircle2, Download, FileSpreadsheet, Upload, XCircle } from 'lucide-react'
import { toast } from 'sonner'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { EmptyState } from '@/components/app/States'
import {
  buildInviteCsv,
  inviteCsvTemplate,
  parseInviteCsv,
  type CsvInviteParseResult,
} from '@/components/portal/csv-invite-parse'

interface ApiResultRow {
  email: string
  ok: boolean
  error?: string
  acceptUrl?: string
}

interface ApiResult {
  results: ApiResultRow[]
  errors: { line: number; message: string }[]
}

type Step = 'upload' | 'preview' | 'results'

const STEPS: { id: Step; label: string }[] = [
  { id: 'upload', label: 'Upload' },
  { id: 'preview', label: 'Preview & check' },
  { id: 'results', label: 'Results' },
]

/**
 * CSV invite wizard: template download → file upload (or paste) →
 * per-row preview with validation errors → confirm → results from
 * the existing POST /api/app/invites CSV batch contract. Only rows
 * that pass preview validation are sent; the server re-validates
 * and reports per-row outcomes (unknown class, seat limit, …).
 * The CSV rate limit (5 uploads per hour per organization) is
 * surfaced as a distinct 429 message with the retry delay.
 */
export function CsvInviteWizard({ classes }: { classes: { id: string; name: string }[] }) {
  const [step, setStep] = React.useState<Step>('upload')
  const [text, setText] = React.useState('')
  const [fileName, setFileName] = React.useState('')
  const [parsed, setParsed] = React.useState<CsvInviteParseResult | null>(null)
  const [serverError, setServerError] = React.useState<string | null>(null)
  const [retryAfter, setRetryAfter] = React.useState<string | null>(null)
  const [result, setResult] = React.useState<ApiResult | null>(null)
  const [busy, setBusy] = React.useState(false)
  const classNames = React.useMemo(() => classes.map((c) => c.name), [classes])

  function downloadTemplate() {
    const blob = new Blob([inviteCsvTemplate(classes[0]?.name)], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'invite-template.csv'
    a.click()
    URL.revokeObjectURL(url)
  }

  async function onFile(file: File) {
    setFileName(file.name)
    setServerError(null)
    setRetryAfter(null)
    try {
      setText(await file.text())
    } catch {
      setServerError('Could not read that file.')
    }
  }

  function preview() {
    const next = parseInviteCsv(text, classNames)
    setParsed(next)
    setServerError(null)
    setRetryAfter(null)
    setStep('preview')
  }

  const validRows = React.useMemo(() => parsed?.rows.filter((r) => r.valid) ?? [], [parsed])
  const invalidRows = React.useMemo(() => parsed?.rows.filter((r) => !r.valid) ?? [], [parsed])

  async function confirm() {
    if (validRows.length === 0) return
    setBusy(true)
    setServerError(null)
    setRetryAfter(null)
    try {
      const res = await fetch('/api/app/invites', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ csv: buildInviteCsv(validRows) }),
      })
      const data = await res.json().catch(() => ({}))
      if (res.status === 429) {
        const retry = res.headers.get('Retry-After')
        setRetryAfter(retry)
        setServerError(
          'CSV invite uploads are limited to 5 per hour per organization. ' +
            (retry
              ? `Try again in about ${Math.ceil(Number(retry) / 60)} minute(s), or invite students one at a time instead.`
              : 'Try again later, or invite students one at a time instead.'),
        )
        return
      }
      if (!res.ok) {
        setServerError(data.error ?? 'CSV upload failed.')
        return
      }
      setResult(data as ApiResult)
      setStep('results')
      const created = (data.results as ApiResultRow[]).filter((r) => r.ok).length
      toast.success(`${created} invite(s) sent.`)
    } catch {
      setServerError('Could not reach the server.')
    } finally {
      setBusy(false)
    }
  }

  function reset() {
    setStep('upload')
    setText('')
    setFileName('')
    setParsed(null)
    setResult(null)
    setServerError(null)
    setRetryAfter(null)
  }

  return (
    <div className="space-y-4">
      <ol className="flex flex-wrap items-center gap-2 text-sm" aria-label="Invite wizard steps">
        {STEPS.map((s, i) => (
          <li key={s.id} className="flex items-center gap-2">
            {i > 0 && <span className="text-muted-foreground" aria-hidden="true">→</span>}
            <span
              aria-current={step === s.id ? 'step' : undefined}
              className={step === s.id ? 'font-semibold' : 'text-muted-foreground'}
            >
              {i + 1}. {s.label}
            </span>
          </li>
        ))}
      </ol>

      {step === 'upload' && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Upload a CSV of students</CardTitle>
            <CardDescription>
              Columns: name, email, class — one student per line. A header row is optional, and rows may be in
              any column order if a header is present. Class names must match your classes exactly
              (capitalisation does not matter).
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <Button type="button" variant="outline" onClick={downloadTemplate}>
                <Download className="size-4" aria-hidden="true" />
                Download CSV template
              </Button>
              <p className="text-muted-foreground mt-2 text-sm">
                The template has two example rows using {classes[0] ? `“${classes[0].name}”` : 'your first class'}.
                Replace them with your students — the preview step shows every row before anything is sent.
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="csv-invite-file">CSV file</Label>
              <Input
                id="csv-invite-file"
                type="file"
                accept=".csv,text/csv"
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (f) void onFile(f)
                }}
              />
              {fileName && (
                <p className="text-muted-foreground text-sm">
                  Selected file: {fileName}
                </p>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="csv-invite-paste">Or paste the CSV contents</Label>
              <Textarea
                id="csv-invite-paste"
                rows={8}
                value={text}
                onChange={(e) => {
                  setText(e.target.value)
                  setFileName('')
                }}
                placeholder={'name,email,class\nSara Student,sara@example.com,Year 11 Maths'}
                className="font-mono text-sm"
              />
            </div>
            {classes.length === 0 && (
              <p className="text-sm text-amber-700 dark:text-amber-400" role="alert">
                You have no classes yet. Create a class first — every CSV row needs a class.
              </p>
            )}
            {serverError && (
              <p className="text-destructive text-sm" role="alert">
                {serverError}
              </p>
            )}
            <Button type="button" onClick={preview} disabled={!text.trim() || classes.length === 0}>
              <Upload className="size-4" aria-hidden="true" />
              Preview rows
            </Button>
          </CardContent>
        </Card>
      )}

      {step === 'preview' && parsed && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Preview</CardTitle>
            <CardDescription>
              {validRows.length} row(s) ready to send, {invalidRows.length} with errors. Only valid rows are
              sent; fix the errors in your file and upload again to include the rest.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {parsed.errors.map((e) => (
              <p key={e.line} className="text-destructive text-sm" role="alert">
                {e.message}
              </p>
            ))}
            {parsed.rows.length === 0 ? (
              <EmptyState
                icon={FileSpreadsheet}
                title="No student rows found"
                description="Add at least one row under the name,email,class header, then preview again."
                actionLabel="Back to upload"
                onAction={() => setStep('upload')}
              />
            ) : (
              <div className="overflow-x-auto rounded-xl border">
                <table className="w-full min-w-[560px] text-left text-sm">
                  <thead>
                    <tr className="border-b">
                      <th scope="col" className="px-3 py-2">Line</th>
                      <th scope="col" className="px-3 py-2">Name</th>
                      <th scope="col" className="px-3 py-2">Email</th>
                      <th scope="col" className="px-3 py-2">Class</th>
                      <th scope="col" className="px-3 py-2">Status</th>
                      <th scope="col" className="px-3 py-2">Errors</th>
                    </tr>
                  </thead>
                  <tbody>
                    {parsed.rows.map((row) => (
                      <tr key={row.line} className="border-b align-top last:border-b-0">
                        <td className="tnum px-3 py-2">{row.line}</td>
                        <td className="px-3 py-2">{row.name || '—'}</td>
                        <td className="px-3 py-2 break-all">{row.email || '—'}</td>
                        <td className="px-3 py-2">{row.className || '—'}</td>
                        <td className="px-3 py-2">
                          {row.valid ? (
                            <Badge variant="success">
                              <CheckCircle2 className="size-3" aria-hidden="true" /> Ready
                            </Badge>
                          ) : (
                            <Badge variant="destructive">
                              <XCircle className="size-3" aria-hidden="true" /> Error
                            </Badge>
                          )}
                        </td>
                        <td className="text-destructive px-3 py-2">
                          {row.errors.length > 0 ? row.errors.join(' ') : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {serverError && (
              <div role="alert">
                <p className="text-destructive text-sm">{serverError}</p>
                {retryAfter && (
                  <p className="text-muted-foreground mt-1 text-sm">
                    This limit is per organization, not per person — a colleague uploading CSVs counts against
                    the same limit.
                  </p>
                )}
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" onClick={() => setStep('upload')}>
                Back
              </Button>
              <Button type="button" onClick={confirm} disabled={validRows.length === 0} loading={busy}>
                Send {validRows.length} invite{validRows.length === 1 ? '' : 's'}
              </Button>
            </div>
            <p className="text-muted-foreground text-sm">
              Invites expire in 7 days. CSV uploads are limited to 5 per hour per organization.
            </p>
          </CardContent>
        </Card>
      )}

      {step === 'results' && result && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Results</CardTitle>
            <CardDescription role="status">
              {result.results.filter((r) => r.ok).length} invite(s) sent,{' '}
              {result.results.filter((r) => !r.ok).length} failed, {result.errors.length} row(s) rejected
              before sending.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {result.results.filter((r) => r.ok && r.acceptUrl).length > 0 && (
              <div>
                <h3 className="text-sm font-medium">Local dev invite links (email is not configured)</h3>
                <ul className="mt-2 space-y-1 text-sm">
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
                </ul>
              </div>
            )}
            {result.results.filter((r) => !r.ok).length > 0 && (
              <div>
                <h3 className="text-sm font-medium">Failed</h3>
                <ul className="mt-2 space-y-1 text-sm">
                  {result.results
                    .filter((r) => !r.ok)
                    .map((r) => (
                      <li key={r.email} className="text-destructive">
                        {r.email}: {r.error ?? 'Failed to create invite.'}
                      </li>
                    ))}
                </ul>
              </div>
            )}
            {result.errors.length > 0 && (
              <div>
                <h3 className="text-sm font-medium">Rejected rows</h3>
                <ul className="mt-2 space-y-1 text-sm">
                  {result.errors.map((e) => (
                    <li key={e.line} className="text-destructive">
                      Line {e.line}: {e.message}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <Button type="button" variant="outline" onClick={reset}>
              Upload another file
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
