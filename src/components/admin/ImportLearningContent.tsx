'use client'

import React from 'react'
import { newLearningContent, type ContentKind } from '@/lib/learning-content'

/**
 * Super-admin JSON import for study content, at
 * /admin/import-learning-content. Pastes or uploads one versioned
 * document (schema elite-exam-prep/learning-content v1), validates it
 * on the server, and creates a draft — or publishes it immediately
 * when asked. Only reachable inside the admin panel, by superAdmins.
 */
export default function ImportLearningContent() {
  const [json, setJson] = React.useState('')
  const [kind, setKind] = React.useState<ContentKind>('quiz')
  const [publish, setPublish] = React.useState(false)
  const [slug, setSlug] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [created, setCreated] = React.useState<{ id: string; slug: string; kind: string; status: string; revision: number } | null>(null)

  function loadTemplate() {
    setJson(JSON.stringify(newLearningContent(kind), null, 2))
    setError(null)
    setCreated(null)
  }

  async function onFile(file: File | undefined) {
    if (!file) return
    setJson(await file.text())
    setError(null)
    setCreated(null)
  }

  async function submit() {
    setBusy(true)
    setError(null)
    setCreated(null)
    try {
      const res = await fetch('/api/app/study/import', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ json, publish, slug: slug.trim() || undefined }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) throw new Error(data?.error ?? `Import failed (${res.status}).`)
      setCreated(data)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Import failed.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div style={{ padding: 24, maxWidth: 960 }}>
      <h1>Import learning content</h1>
      <p>
        Import one study item — a lecture, notes, quiz or past paper — as JSON in the versioned format
        (<code>elite-exam-prep/learning-content</code>, version 1). The exam and subject must already exist in the
        curriculum, and notes, quizzes and papers must name a lecture that belongs to that subject. The item is
        created as a draft unless you choose to publish it straight away; publishing snapshots it for students.
      </p>

      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', margin: '16px 0', alignItems: 'center' }}>
        <label>
          Template{' '}
          <select value={kind} onChange={(e) => setKind(e.target.value as ContentKind)}>
            <option value="lecture">Lecture</option>
            <option value="notes">Notes</option>
            <option value="quiz">Quiz</option>
            <option value="paper">Past paper</option>
          </select>
        </label>
        <button type="button" onClick={loadTemplate}>
          Load template
        </button>
        <label>
          JSON file{' '}
          <input
            type="file"
            accept=".json,application/json"
            onChange={(e) => void onFile(e.target.files?.[0])}
          />
        </label>
      </div>

      <label style={{ display: 'block', fontWeight: 600 }}>
        JSON document
        <textarea
          value={json}
          onChange={(e) => setJson(e.target.value)}
          rows={22}
          spellCheck={false}
          style={{ display: 'block', width: '100%', marginTop: 8, fontFamily: 'monospace', fontSize: 13 }}
          placeholder='{"schema": "elite-exam-prep/learning-content", "schemaVersion": 1, "kind": "quiz", ...}'
        />
      </label>

      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginTop: 16, alignItems: 'center' }}>
        <label>
          Slug (optional, auto-generated when empty){' '}
          <input value={slug} onChange={(e) => setSlug(e.target.value)} placeholder="e.g. quiz-algebra-check" />
        </label>
        <label>
          <input type="checkbox" checked={publish} onChange={(e) => setPublish(e.target.checked)} /> Publish
          immediately
        </label>
        <button type="button" onClick={() => void submit()} disabled={busy || !json.trim()}>
          {busy ? 'Importing…' : 'Import'}
        </button>
      </div>

      {error && (
        <p role="alert" style={{ color: '#b91c1c', marginTop: 16 }}>
          {error}
        </p>
      )}
      {created && (
        <p role="status" style={{ color: '#15803d', marginTop: 16 }}>
          Created {created.kind} <strong>{created.slug}</strong> as {created.status} (revision {created.revision}).{' '}
          <a href={`/admin/collections/learningContents/${created.id}`}>Open it in the admin panel</a>.
        </p>
      )}
    </div>
  )
}
