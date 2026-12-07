'use client'

import { useRouter } from 'next/navigation'
import React from 'react'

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
  const [name, setName] = React.useState('')
  const [teacherIds, setTeacherIds] = React.useState<string[]>([])
  const [examAccessId, setExamAccessId] = React.useState('')
  const [error, setError] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setBusy(true)
    try {
      // Classes are created through the Payload REST API, whose
      // collection access limits creation to the caller's own org.
      const res = await fetch('/api/classes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          organization: organizationId,
          name,
          teachers: teacherIds,
          examAccess: examAccessId || null,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setError(data?.errors?.[0]?.message ?? data?.message ?? 'Could not create the class.')
        return
      }
      setName('')
      router.refresh()
    } catch {
      setError('Could not reach the server.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3 rounded-lg bg-white p-4 ring-1 ring-slate-200">
      <h3 className="font-medium">Create a class</h3>
      <div>
        <label htmlFor="class-name" className="block text-sm font-medium">Class name</label>
        <input id="class-name" required value={name} onChange={(e) => setName(e.target.value)} className="mt-1 w-full rounded-md bg-white px-3 py-2 ring-1 ring-slate-300" />
      </div>
      {teachers.length > 0 && (
        <fieldset>
          <legend className="text-sm font-medium">Teachers assigned to this class</legend>
          <div className="mt-1 space-y-1">
            {teachers.map((t) => (
              <label key={t.id} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={teacherIds.includes(t.id)}
                  onChange={(e) => setTeacherIds((ids) => (e.target.checked ? [...ids, t.id] : ids.filter((x) => x !== t.id)))}
                />
                {t.name}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {grants.length > 0 && (
        <div>
          <label htmlFor="grant" className="block text-sm font-medium">Linked exam access</label>
          <select id="grant" value={examAccessId} onChange={(e) => setExamAccessId(e.target.value)} className="mt-1 w-full rounded-md bg-white px-3 py-2 ring-1 ring-slate-300">
            <option value="">None</option>
            {grants.map((g) => (
              <option key={g.id} value={g.id}>{g.label}</option>
            ))}
          </select>
        </div>
      )}
      {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
      <button type="submit" disabled={busy} className="rounded-md bg-indigo-600 px-4 py-2 text-sm text-white disabled:opacity-50">
        {busy ? 'Creating…' : 'Create class'}
      </button>
    </form>
  )
}
