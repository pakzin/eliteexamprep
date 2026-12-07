'use client'

import React from 'react'

export function InviteForm({
  role,
  classes,
}: {
  role: 'teacher' | 'student'
  classes: { id: string; name: string }[]
}) {
  const [email, setEmail] = React.useState('')
  const [classId, setClassId] = React.useState('')
  const [message, setMessage] = React.useState<string | null>(null)
  const [devLink, setDevLink] = React.useState<string | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setMessage(null)
    setBusy(true)
    try {
      const res = await fetch('/api/app/invites', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, role, classId: classId || undefined }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setError(data.error ?? 'Could not send the invite.')
        return
      }
      setMessage(`Invite sent to ${email}. It expires in 7 days.${data.emailSent === false ? ' Email is not configured locally, so no email was sent.' : ''}`)
      setDevLink(data.acceptUrl ?? null)
      setEmail('')
      setClassId('')
    } catch {
      setError('Could not reach the server.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3 rounded-lg bg-white p-4 ring-1 ring-slate-200">
      <h3 className="font-medium">Invite a {role}</h3>
      <div>
        <label htmlFor={`email-${role}`} className="block text-sm font-medium">Email</label>
        <input id={`email-${role}`} type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="mt-1 w-full rounded-md bg-white px-3 py-2 ring-1 ring-slate-300" />
      </div>
      {role === 'student' && classes.length > 0 && (
        <div>
          <label htmlFor="invite-class" className="block text-sm font-medium">Class</label>
          <select id="invite-class" value={classId} onChange={(e) => setClassId(e.target.value)} className="mt-1 w-full rounded-md bg-white px-3 py-2 ring-1 ring-slate-300">
            <option value="">No class assigned</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </div>
      )}
      {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
      {message && <p className="text-sm text-emerald-700">{message}</p>}
      {devLink && (
        <p className="break-all text-xs text-slate-600">
          Local dev invite link (Brevo not configured): <a className="text-indigo-600 underline" href={devLink}>{devLink}</a>
        </p>
      )}
      <button type="submit" disabled={busy} className="rounded-md bg-indigo-600 px-4 py-2 text-sm text-white hover:bg-indigo-700 disabled:opacity-50">
        {busy ? 'Sending…' : 'Send invite'}
      </button>
    </form>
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
    } catch {
      setError('Could not read that file.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="rounded-lg bg-white p-4 ring-1 ring-slate-200">
      <h3 className="font-medium">Invite students by CSV</h3>
      <p className="mt-1 text-sm text-slate-500">Columns: name, email, class — one student per line. A header row is optional.</p>
      <label className="mt-3 block">
        <span className="sr-only">CSV file</span>
        <input
          type="file"
          accept=".csv,text/csv"
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) void onFile(f)
          }}
          className="text-sm"
        />
      </label>
      {fileName && <p className="mt-1 text-sm text-slate-500">{fileName}{busy ? ' — uploading…' : ''}</p>}
      {error && <p className="mt-2 text-sm text-red-600" role="alert">{error}</p>}
      {result && (
        <div className="mt-3 text-sm">
          <p>{result.results.filter((r) => r.ok).length} invite(s) sent, {result.results.filter((r) => !r.ok).length} failed.</p>
          <ul className="mt-2 space-y-1">
            {result.results.filter((r) => r.ok && r.acceptUrl).map((r) => (
              <li key={r.email} className="break-all text-slate-600">{r.email}: <a className="text-indigo-600 underline" href={r.acceptUrl}>{r.acceptUrl}</a></li>
            ))}
            {result.results.filter((r) => !r.ok).map((r) => (
              <li key={r.email} className="text-red-600">{r.email}: {r.error}</li>
            ))}
            {result.errors.map((e) => (
              <li key={e.line} className="text-red-600">Line {e.line}: {e.message}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
