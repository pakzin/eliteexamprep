'use client'

import React from 'react'

interface PreviewRow {
  index: number
  slug: string
  valid: boolean
  errors: string[]
  preview: Record<string, unknown> | null
}

/** Skills arrive in the preview as an array of strings; anything else counts as none. */
function previewSkills(preview: Record<string, unknown> | null): string[] {
  if (!preview || !Array.isArray(preview.skills)) return []
  return preview.skills.map(String).map((s) => s.trim()).filter(Boolean)
}

/** Estimated minutes in the preview, or null when the row has none. */
function previewEstimatedMinutes(preview: Record<string, unknown> | null): number | null {
  if (!preview) return null
  const value = Number(preview.estimatedMinutes)
  return Number.isFinite(value) && preview.estimatedMinutes !== null && preview.estimatedMinutes !== ''
    ? value
    : null
}

/**
 * Super-admin question importer, at /admin/import. Upload a CSV
 * or JSON file, preview every row with validation errors
 * highlighted, then confirm the import. Upserts by slug and
 * reports created / updated / skipped counts.
 *
 * Presentation only was restyled (Phase 4): the upload / preview /
 * confirm logic below is unchanged. Styling is inline with
 * Payload's own theme variables, because the admin panel does not
 * load the frontend globals.css — Tailwind/shadcn classes render
 * unstyled here.
 */
export default function ImportQuestions() {
  const [format, setFormat] = React.useState<'csv' | 'json'>('csv')
  const [data, setData] = React.useState('')
  const [rows, setRows] = React.useState<PreviewRow[] | null>(null)
  const [counts, setCounts] = React.useState<{ valid: number; invalid: number; total: number } | null>(null)
  const [result, setResult] = React.useState<{ created: number; updated: number; skipped: number } | null>(null)
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  async function onFile(file: File | undefined) {
    if (!file) return
    setData(await file.text())
    setRows(null)
    setResult(null)
    setError(null)
    setFormat(file.name.toLowerCase().endsWith('.json') ? 'json' : 'csv')
  }

  async function preview() {
    setBusy(true)
    setError(null)
    setResult(null)
    try {
      const res = await fetch('/api/app/questions/import', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ format, data, confirm: false }),
      })
      const json = await res.json().catch(() => null)
      if (!res.ok) throw new Error(json?.error ?? `Preview failed (${res.status}).`)
      setRows(json.rows)
      setCounts(json.counts)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Preview failed.')
    } finally {
      setBusy(false)
    }
  }

  async function confirmImport() {
    setBusy(true)
    setError(null)
    try {
      const res = await fetch('/api/app/questions/import', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ format, data, confirm: true }),
      })
      const json = await res.json().catch(() => null)
      if (!res.ok) throw new Error(json?.error ?? `Import failed (${res.status}).`)
      setResult({ created: json.created, updated: json.updated, skipped: json.skipped })
      setRows(json.rows ?? rows)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Import failed.')
    } finally {
      setBusy(false)
    }
  }

  const fieldStyle: React.CSSProperties = {
    background: 'var(--theme-elevation-0)',
    color: 'inherit',
    border: '1px solid var(--theme-border-color)',
    borderRadius: 6,
    padding: '8px 10px',
    fontSize: 14,
  }

  return (
    <div style={{ padding: 24, maxWidth: 960 }}>
      <h1>Import questions</h1>
      <p style={{ opacity: 0.75, fontSize: 13 }}>
        Upload a CSV or JSON file of questions. Rows are validated against the same rules as the seed import,
        and upserted by slug: existing questions are updated, new ones are created. Nothing is saved until you
        confirm the preview. CSV columns: slug, topicSlug, text, answerType, correctAnswer, marks, difficulty,
        commandWord, skills, estimatedMinutes, hints, workedSolution, options.
      </p>
      <p>
        <a href="/api/app/questions/template">Download the CSV template</a> ·{' '}
        <a href="/admin/ocr">Extract questions from a past paper (PDF / photo OCR)</a>
      </p>

      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', margin: '16px 0', alignItems: 'center' }}>
        <label>
          Format{' '}
          <select value={format} onChange={(e) => setFormat(e.target.value as 'csv' | 'json')} style={fieldStyle}>
            <option value="csv">CSV</option>
            <option value="json">JSON</option>
          </select>
        </label>
        <label>
          File{' '}
          <input
            type="file"
            accept=".csv,.json"
            onChange={(e) => onFile(e.target.files?.[0])}
            style={fieldStyle}
          />
        </label>
      </div>

      <label style={{ display: 'block', fontWeight: 600 }}>
        Or paste the file contents
        <textarea
          value={data}
          onChange={(e) => {
            setData(e.target.value)
            setRows(null)
            setResult(null)
          }}
          rows={10}
          spellCheck={false}
          style={{
            ...fieldStyle,
            display: 'block',
            width: '100%',
            marginTop: 8,
            fontFamily: 'monospace',
            fontSize: 13,
          }}
        />
      </label>

      <div style={{ display: 'flex', gap: 12, marginTop: 16 }}>
        <button type="button" onClick={preview} disabled={busy || !data.trim()}>
          {busy ? 'Working…' : 'Preview'}
        </button>
        <button type="button" onClick={confirmImport} disabled={busy || !rows || (counts?.valid ?? 0) === 0}>
          Confirm import
        </button>
      </div>

      {error && (
        <p role="alert" style={{ color: 'var(--theme-error-500, #b91c1c)', marginTop: 16 }}>
          {error}
        </p>
      )}
      {counts && (
        <p role="status" style={{ marginTop: 16 }}>
          {counts.total} rows: {counts.valid} valid, {counts.invalid} with errors.
        </p>
      )}
      {result && (
        <p role="status" style={{ color: 'var(--theme-success-500, #15803d)', marginTop: 8 }}>
          Import complete: {result.created} created, {result.updated} updated, {result.skipped} skipped.
        </p>
      )}

      {rows && rows.length === 0 && counts && (
        <p style={{ marginTop: 16 }}>No rows found in the file.</p>
      )}

      {rows && rows.length > 0 && (
        <div style={{ overflowX: 'auto', marginTop: 16 }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
            <thead>
              <tr>
                <th style={{ textAlign: 'left', borderBottom: '1px solid var(--theme-border-color)', padding: '8px 8px 8px 0' }}>Row</th>
                <th style={{ textAlign: 'left', borderBottom: '1px solid var(--theme-border-color)', padding: 8 }}>Slug</th>
                <th style={{ textAlign: 'left', borderBottom: '1px solid var(--theme-border-color)', padding: 8 }}>Question</th>
                <th style={{ textAlign: 'left', borderBottom: '1px solid var(--theme-border-color)', padding: 8 }}>Difficulty</th>
                <th style={{ textAlign: 'left', borderBottom: '1px solid var(--theme-border-color)', padding: 8 }}>Command word</th>
                <th style={{ textAlign: 'left', borderBottom: '1px solid var(--theme-border-color)', padding: 8 }}>Skills</th>
                <th style={{ textAlign: 'left', borderBottom: '1px solid var(--theme-border-color)', padding: 8 }}>Est. minutes</th>
                <th style={{ textAlign: 'left', borderBottom: '1px solid var(--theme-border-color)', padding: 8 }}>Errors</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) => (
                <tr key={i} style={{ background: row.valid ? 'transparent' : 'var(--theme-error-100, #fef2f2)' }}>
                  <td style={{ padding: '8px 8px 8px 0', fontVariantNumeric: 'tabular-nums' }}>{row.index}</td>
                  <td style={{ padding: 8 }}>{row.slug}</td>
                  <td style={{ padding: 8 }}>{row.preview ? String(row.preview.text ?? '') : '—'}</td>
                  <td style={{ padding: 8 }}>{row.preview ? String(row.preview.difficulty ?? '') : '—'}</td>
                  <td style={{ padding: 8 }}>
                    {!row.preview
                      ? '—'
                      : row.preview.commandWord
                        ? String(row.preview.commandWord)
                        : 'Not set'}
                  </td>
                  <td style={{ padding: 8 }}>
                    {!row.preview
                      ? '—'
                      : previewSkills(row.preview).length > 0
                        ? previewSkills(row.preview).join(', ')
                        : 'No skills listed'}
                  </td>
                  <td style={{ padding: 8, fontVariantNumeric: 'tabular-nums' }}>
                    {!row.preview
                      ? '—'
                      : previewEstimatedMinutes(row.preview) !== null
                        ? `${previewEstimatedMinutes(row.preview)} min`
                        : 'Not set'}
                  </td>
                  <td style={{ padding: 8, color: 'var(--theme-error-500, #b91c1c)' }}>{row.errors.join('; ')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
