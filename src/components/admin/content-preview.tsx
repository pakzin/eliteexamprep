'use client'

import React from 'react'
import { MathBlock, MathText } from '@/components/MathText'

/**
 * Content workflow — "Preview as student" admin view, at
 * /admin/content-preview (registered by the coordinator in
 * payload.config.ts; see the report for the exact snippet).
 *
 * Lists unpublished learning content (`draft` and `in review`
 * statuses) and renders the student-facing projection of the
 * selected item, fetched from the superAdmin-only preview
 * endpoint. The projection is read-only and never contains quiz
 * answer keys; nothing here records completions or attempts.
 *
 * Styling is inline with Payload's own theme variables
 * (`--theme-elevation-*`, `--theme-border-color`), because the
 * admin panel does not load the frontend globals.css — Tailwind /
 * shadcn classes render unstyled here (see OverviewView).
 */

interface UnpublishedDoc {
  id: string
  slug: string
  kind: string
  status: string
  title: string
  revision: number
}

interface PreviewDoc {
  id: string
  slug: string
  kind: string
  status: string
  title: string
  subject: string | null
  lecture: string | null
  topic: string | null
  year: number | null
  revision: number
  content: any
}

const card: React.CSSProperties = {
  background: 'var(--theme-elevation-100)',
  border: '1px solid var(--theme-border-color)',
  borderRadius: 12,
  padding: 16,
}

const muted: React.CSSProperties = { opacity: 0.75, fontSize: 13 }

export default function ContentPreview() {
  const [items, setItems] = React.useState<UnpublishedDoc[] | null>(null)
  const [selectedId, setSelectedId] = React.useState<string | null>(null)
  const [preview, setPreview] = React.useState<PreviewDoc | null>(null)
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  React.useEffect(() => {
    ;(async () => {
      try {
        const res = await fetch(
          '/api/learningContents?where[status][not_equals]=published&limit=100&depth=0&sort=slug',
          { credentials: 'include' },
        )
        if (!res.ok) throw new Error(`Could not load unpublished content (${res.status}). Sign in as a super admin.`)
        const json = await res.json()
        setItems(json.docs as UnpublishedDoc[])
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not load unpublished content.')
      }
    })()
  }, [])

  async function loadPreview(id: string) {
    setSelectedId(id)
    setBusy(true)
    setError(null)
    setPreview(null)
    try {
      const res = await fetch(`/api/app/study/preview?id=${encodeURIComponent(id)}`, { credentials: 'include' })
      const json = await res.json().catch(() => null)
      if (!res.ok) throw new Error(json?.error ?? `Preview failed (${res.status}).`)
      setPreview(json as PreviewDoc)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Preview failed.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div style={{ padding: 24, maxWidth: 960 }}>
      <h1>Preview as student</h1>
      <p style={muted}>
        Unpublished study content is invisible to students. Select an item to see exactly what a student will see
        once it is published — quiz answer keys are never shown in a preview, and previewing never records
        progress or attempts.
      </p>

      {error && (
        <p role="alert" style={{ color: 'var(--theme-error-500, #b91c1c)', marginTop: 16 }}>
          {error}
        </p>
      )}
      {!items && !error && <p style={{ marginTop: 16 }}>Loading…</p>}

      {items && items.length === 0 && (
        <p style={{ marginTop: 16 }}>Nothing unpublished. Create a draft in Learning Contents, or import one, to preview it here.</p>
      )}

      {items && items.length > 0 && (
        <ul style={{ listStyle: 'none', margin: '16px 0 0', padding: 0, display: 'grid', gap: 8 }}>
          {items.map((item) => (
            <li key={item.id} style={card}>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12, justifyContent: 'space-between' }}>
                <div>
                  <strong>{item.title}</strong>{' '}
                  <span style={muted}>
                    {item.kind} · {item.status} · {item.slug} · revision {item.revision}
                  </span>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="button" onClick={() => void loadPreview(item.id)} aria-pressed={selectedId === item.id}>
                    {selectedId === item.id && busy ? 'Loading…' : 'Preview as student'}
                  </button>
                  <a href={`/admin/collections/learningContents/${item.id}`}>Open in admin</a>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      {preview && (
        <section aria-label={`Student preview of ${preview.title}`} style={{ ...card, marginTop: 24 }}>
          <p
            style={{
              background: 'var(--theme-elevation-200)',
              border: '1px solid var(--theme-border-color)',
              borderRadius: 8,
              padding: '8px 12px',
              fontSize: 13,
              marginTop: 0,
            }}
          >
            Student preview — students cannot see this {preview.status} item yet. Answer keys are hidden, and
            nothing you do here is recorded.
          </p>
          <h2 style={{ marginTop: 12 }}>{preview.title}</h2>
          <p style={muted}>
            {preview.kind}
            {preview.subject ? ` · ${preview.subject}` : ''}
            {preview.lecture ? ` · ${preview.lecture}` : ''}
            {preview.topic ? ` · ${preview.topic}` : ''}
            {preview.year ? ` · ${preview.year}` : ''}
            {' · '}Revision {preview.revision} · {preview.status}
          </p>

          {preview.content?.description && (
            <p style={{ marginTop: 12 }}>
              <MathText text={preview.content.description} />
            </p>
          )}

          {preview.kind === 'lecture' && (
            <div style={{ marginTop: 12 }}>
              {preview.content?.videoUrl && (
                <p>
                  <a href={preview.content.videoUrl} target="_blank" rel="noreferrer">
                    Watch the lecture video ↗
                  </a>
                </p>
              )}
              {preview.content?.transcript && (
                <div style={{ marginTop: 12 }}>
                  <h3>Transcript</h3>
                  <MathBlock text={preview.content.transcript} />
                </div>
              )}
              <p style={muted}>In the student app, a “Mark complete” button appears here. Previewing does not mark anything complete.</p>
            </div>
          )}

          {preview.kind === 'notes' && (
            <div style={{ marginTop: 12 }}>
              <MathBlock text={preview.content?.body ?? ''} />
              <p style={muted}>In the student app, a “Mark complete” button appears here. Previewing does not mark anything complete.</p>
            </div>
          )}

          {preview.kind === 'paper' && (
            <div style={{ marginTop: 12, display: 'grid', gap: 12 }}>
              {preview.content?.instructions && (
                <div>
                  <h3>Instructions</h3>
                  <MathBlock text={preview.content.instructions} />
                </div>
              )}
              {(preview.content?.questions ?? []).map((q: any, i: number) => (
                <div key={i} style={{ ...card, background: 'var(--theme-elevation-0)' }}>
                  <p style={{ fontWeight: 600, marginTop: 0 }}>
                    {q.label ? `${q.label} · ` : `Question ${i + 1} · `}{q.marks} mark{q.marks === 1 ? '' : 's'}
                  </p>
                  <MathBlock text={q.text} />
                  {(q.subparts ?? []).map((part: any, pi: number) => (
                    <div key={pi} style={{ marginTop: 12, paddingLeft: 12, borderLeft: '2px solid var(--theme-border-color)' }}>
                      <p style={{ fontWeight: 600, marginTop: 0 }}>
                        {part.label} · {part.marks} mark{part.marks === 1 ? '' : 's'}
                      </p>
                      <MathBlock text={part.text} />
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}

          {preview.kind === 'quiz' && (
            <div style={{ marginTop: 12, display: 'grid', gap: 12 }}>
              {(preview.content?.questions ?? []).map((q: any, i: number) => (
                <div key={i} style={{ ...card, background: 'var(--theme-elevation-0)' }}>
                  <p style={{ fontWeight: 600, marginTop: 0 }}>Question {i + 1}</p>
                  <MathBlock text={q.text} />
                  <ol style={{ marginTop: 8, paddingLeft: 20 }}>
                    {(q.options ?? []).map((option: string, oi: number) => (
                      <li key={oi}>
                        <MathText text={option} />
                      </li>
                    ))}
                  </ol>
                </div>
              ))}
              <p style={muted}>
                In the student app these questions are answered and graded on the server. This preview shows no
                correct answers and accepts no answers.
              </p>
            </div>
          )}
        </section>
      )}
    </div>
  )
}
