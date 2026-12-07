'use client'

import React from 'react'

export function ProfileForm({ initialName, initialExamDate }: { initialName: string; initialExamDate: string | null }) {
  const [name, setName] = React.useState(initialName)
  const [examDate, setExamDate] = React.useState(initialExamDate ?? '')
  const [saved, setSaved] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setSaved(false)
    const res = await fetch('/api/app/me', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, examDate: examDate || null }),
    })
    if (!res.ok) {
      const data = await res.json().catch(() => ({}))
      setError(data.error ?? 'Could not save.')
      return
    }
    setSaved(true)
  }

  return (
    <form onSubmit={submit} className="mt-4 max-w-md space-y-4">
      <div>
        <label htmlFor="name" className="block text-sm font-medium">Name</label>
        <input id="name" value={name} onChange={(e) => setName(e.target.value)} required className="mt-1 w-full rounded-md bg-white px-3 py-2 ring-1 ring-slate-300" />
      </div>
      <div>
        <label htmlFor="examDate" className="block text-sm font-medium">Exam date</label>
        <input id="examDate" type="date" value={examDate} onChange={(e) => setExamDate(e.target.value)} className="mt-1 w-full rounded-md bg-white px-3 py-2 ring-1 ring-slate-300" />
        <p className="mt-1 text-xs text-slate-500">Used for the countdown on your dashboard.</p>
      </div>
      {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
      {saved && <p className="text-sm text-emerald-700">Saved.</p>}
      <button type="submit" className="rounded-md bg-indigo-600 px-4 py-2 text-white hover:bg-indigo-700">Save profile</button>
    </form>
  )
}
