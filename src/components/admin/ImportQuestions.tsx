'use client'

import React from 'react'

interface PreviewRow {
  index: number
  slug: string
  valid: boolean
  errors: string[]
  preview: Record<string, unknown> | null
}

/**
 * Super-admin question importer, at /admin/import. Upload a CSV
 * or JSON file, preview every row with validation errors
 * highlighted, then confirm the import. Upserts by slug and
 * reports created / updated / skipped counts.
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

  return (
    <div style={{ padding: 24, maxWidth: 960 }}>
      <h1>Import questions</h1>
      <p>
        Upload a CSV or JSON file of questions. Rows are validated against the same rules as the seed import,
        and upserted by slug: existing questions are updated, new ones are created. Nothing is saved until you
        confirm the preview.
      </p>
      <p>
        <a href="/api/app/questions/template">Download the CSV template</a>
      </p>

      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', margin: '16px 0', alignItems: 'center' }}>
        <label>
          Format{' '}
          <select value={format} onChange={(e) => setFormat(e.target.value as 'csv' | 'json')}>
            <option value="csv">CSV</option>
            <option value="json">JSON</option>
          </select>
        </label>
        <label>
          File <input type="file" accept=".csv,.json" onChange={(e) => onFile(e.target.files?.[0])} />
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
          style={{ display: 'block', width: '100%', marginTop: 8, fontFamily: 'monospace', fontSize: 13 }}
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
        <p role="alert" style={{ color: '#b91c1c', marginTop: 16 }}>
          {error}
        </p>
      )}
      {counts && (
        <p style={{ marginTop: 16 }}>
          {counts.total} rows: {counts.valid} valid, {counts.invalid} with errors.
        </p>
      )}
      {result && (
        <p style={{ color: '#15803d', marginTop: 8 }}>
          Import complete: {result.created} created, {result.updated} updated, {result.skipped} skipped.
        </p>
      )}

      {rows && rows.length > 0 && (
        <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 16, fontSize: 14 }}>
          <thead>
            <tr>
              <th style={{ textAlign: 'left', borderBottom: '1px solid #e5e7eb' }}>Row</th>
              <th style={{ textAlign: 'left', borderBottom: '1px solid #e5e7eb' }}>Slug</th>
              <th style={{ textAlign: 'left', borderBottom: '1px solid #e5e7eb' }}>Question</th>
              <th style={{ textAlign: 'left', borderBottom: '1px solid #e5e7eb' }}>Errors</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={i} style={{ background: row.valid ? 'transparent' : '#fef2f2' }}>
                <td>{row.index}</td>
                <td>{row.slug}</td>
                <td>{row.preview ? String(row.preview.text ?? '') : '—'}</td>
                <td style={{ color: '#b91c1c' }}>{row.errors.join('; ')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}
