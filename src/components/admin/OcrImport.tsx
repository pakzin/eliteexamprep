'use client'

import React from 'react'
import {
  applyMarkSchemeAnswers,
  extractMarkSchemeAnswers,
  ocrRowsToPaperDocument,
  questionDraftToJson,
  SAMPLE_PAPER_TEXT,
  validateOcrJsonRow,
  type OcrQuestionJson,
} from '@/lib/ocr-parser'
import { extractCandidatesFromText } from '@/lib/past-paper-extraction'
import { normalizeSlug } from '@/lib/import-mapper'

/**
 * Super-admin paper OCR, at /admin/ocr. Upload a past-paper PDF or
 * photo (or paste its text), review every extracted question, then
 * either download the questions as JSON in the importer/seed shape
 * or save them straight into the `questions` collection through the
 * same super-admin-only import route `/admin/import` uses
 * (upsert by slug). Nothing is saved until the reviewer confirms.
 *
 * Extraction runs in the browser: digital PDFs use their text
 * layer, scanned pages fall back to Tesseract OCR
 * (src/lib/ocr-engine.ts). No key or external service is involved.
 * OCR never invents answers: a row without a topic or a correct
 * answer is blocked from saving until a super admin adds them.
 */

interface EditablePart {
  label: string
  text: string
  answerType: 'numeric' | 'mcq' | 'algebraic'
  correctAnswer: string
  marks: number
}

interface EditableRow extends OcrQuestionJson {
  key: string
  number: number
  confidence: number
  confidenceReasons: string[]
  rawText: string
  included: boolean
  /** Comma-separated skills, edited as text; converted on save/export. */
  skillsText: string
}

interface TopicOption {
  id: string
  slug: string
  name: string
}

const COMMAND_WORDS = ['', 'calculate', 'show that', 'find', 'prove', 'sketch', 'explain', 'hence'] as const

const fieldStyle: React.CSSProperties = {
  background: 'var(--theme-elevation-0)',
  color: 'inherit',
  border: '1px solid var(--theme-border-color)',
  borderRadius: 6,
  padding: '8px 10px',
  fontSize: 14,
}

const cardStyle: React.CSSProperties = {
  border: '1px solid var(--theme-border-color)',
  borderRadius: 10,
  padding: 16,
  marginTop: 16,
  background: 'var(--theme-elevation-0)',
}

function confidenceLabel(confidence: number): { text: string; color: string } {
  if (confidence >= 80) return { text: `High ${confidence}%`, color: 'var(--theme-success-500, #15803d)' }
  if (confidence >= 50) return { text: `Check ${confidence}%`, color: 'var(--theme-warning-500, #b45309)' }
  return { text: `Low ${confidence}%`, color: 'var(--theme-error-500, #b91c1c)' }
}

function toPayloadRow(row: EditableRow): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    slug: row.slug,
    topicSlug: row.topicSlug,
    text: row.text,
    answerType: row.answerType,
    correctAnswer: row.correctAnswer,
    marks: row.marks,
    difficulty: row.difficulty,
    estimatedMinutes: row.estimatedMinutes,
  }
  if (row.commandWord) payload.commandWord = row.commandWord
  const skills = row.skillsText
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  if (skills.length > 0) payload.skills = skills
  if (row.options && row.options.length > 0) payload.options = row.options
  if (row.parts && row.parts.length > 0) {
    payload.parts = row.parts.map((p) => ({
      label: p.label,
      text: p.text,
      answerType: p.answerType,
      correctAnswer: p.correctAnswer,
      marks: p.marks,
    }))
  }
  if (row.paperSlug) payload.paperSlug = row.paperSlug
  return payload
}

export default function OcrImport() {
  const [topics, setTopics] = React.useState<TopicOption[]>([])
  const [slugPrefix, setSlugPrefix] = React.useState('paper')
  const [paperSlug, setPaperSlug] = React.useState('')
  const [defaultTopic, setDefaultTopic] = React.useState('')
  const [sourceText, setSourceText] = React.useState('')
  const [methodNote, setMethodNote] = React.useState<string | null>(null)
  const [rows, setRows] = React.useState<EditableRow[] | null>(null)
  const [extracting, setExtracting] = React.useState(false)
  const [progress, setProgress] = React.useState('')
  const [progressPct, setProgressPct] = React.useState(0)
  const [fileName, setFileName] = React.useState<string | null>(null)
  /** pastPapers row id when opened via /admin/ocr?pastPaper=<id>; saved questions link to it. */
  const [sourcePastPaperId, setSourcePastPaperId] = React.useState<string | null>(null)
  const [dragOver, setDragOver] = React.useState(false)
  const [paperTitle, setPaperTitle] = React.useState('')
  const [paperExam, setPaperExam] = React.useState('')
  const [paperSubject, setPaperSubject] = React.useState('')
  const [paperYear, setPaperYear] = React.useState(new Date().getFullYear())
  const [error, setError] = React.useState<string | null>(null)
  const [markSchemeText, setMarkSchemeText] = React.useState('')
  const [saveResult, setSaveResult] = React.useState<{ created: number; updated: number; skipped: number } | null>(null)
  const [rowErrors, setRowErrors] = React.useState<Record<string, string[]>>({})
  const [busy, setBusy] = React.useState(false)
  const [copied, setCopied] = React.useState(false)
  const [jsonText, setJsonText] = React.useState('')
  const [jsonResult, setJsonResult] = React.useState<string | null>(null)

  React.useEffect(() => {
    // Topic slugs for the per-row topic picker (Payload REST, same
    // admin session). If this fails the picker falls back to typing
    // a topic slug — the import still validates it server-side.
    fetch('/api/topics?limit=200&depth=0', { credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { docs?: { id: string; slug?: string; name?: string }[] } | null) => {
        if (json?.docs) {
          setTopics(
            json.docs
              .filter((d) => d.slug)
              .map((d) => ({ id: String(d.id), slug: String(d.slug), name: String(d.name ?? d.slug) })),
          )
        }
      })
      .catch(() => undefined)
  }, [])

  React.useEffect(() => {
    // OCR bridge (minimal): /admin/ocr?pastPaper=<id> prefills the
    // review screen with that past paper's extracted text, so a
    // super admin extracts questions without re-OCRing a PDF.
    // The text comes through the Payload REST API, whose
    // field-level access returns extractedText to superAdmins
    // only; anyone else gets no text and this silently does
    // nothing beyond the error note.
    const id = new URLSearchParams(window.location.search).get('pastPaper')
    if (!id) return
    fetch(`/api/pastPapers/${encodeURIComponent(id)}?depth=0`, { credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (doc: { title?: string; filename?: string; year?: number; extractedText?: string; slug?: string } | null) => {
          if (!doc || typeof doc.extractedText !== 'string' || !doc.extractedText.trim()) {
            setError('Could not load that past paper’s extracted text. Check the link, or paste the paper text below.')
            return
          }
          const prefix = normalizeSlug((doc.filename ?? '').replace(/\.[^.]+$/, '')) || doc.slug || 'paper'
          setSourcePastPaperId(id)
          setSlugPrefix(prefix)
          if (doc.title) setPaperTitle(doc.title)
          if (doc.filename) setFileName(doc.filename)
          if (typeof doc.year === 'number') setPaperYear(doc.year)
          setSourceText(doc.extractedText)
          setMethodNote(
            `Loaded extracted text from past paper “${doc.title ?? doc.filename ?? id}” — no re-OCR needed.`,
          )
          setRows(buildRows(doc.extractedText, { slugPrefix: prefix }))
        },
      )
      .catch(() => undefined)
    // buildRows reads form state; the bridge supplies its own
    // prefix and runs once on mount by design.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function buildRows(text: string, overrides?: { slugPrefix?: string }): EditableRow[] {
    // Real extracted text carries page furniture ((cid:) artefacts,
    // barcodes, dotted answer space, cover instructions) that the
    // plain parser would fold into question 1. The body extractor
    // strips only that furniture and then runs the unchanged
    // parser; pasted / OCR text without a question-1 line is
    // returned whole, so the sample and paste paths are unchanged.
    const { drafts } = extractCandidatesFromText(text)
    return drafts.map((draft) => {
      const json = questionDraftToJson(draft, {
        slugPrefix: overrides?.slugPrefix ?? slugPrefix ?? 'paper',
        topicSlug: defaultTopic,
        paperSlug: paperSlug || undefined,
      })
      return {
        ...json,
        key: `${draft.number}-${json.slug}`,
        number: draft.number,
        confidence: draft.confidence,
        confidenceReasons: draft.confidenceReasons,
        rawText: draft.rawText,
        included: true,
        skillsText: '',
        parts: (json.parts ?? []).map((p) => ({ ...p, answerType: p.answerType as EditablePart['answerType'] })),
      }
    })
  }

  function parseText() {
    setError(null)
    setSaveResult(null)
    setRowErrors({})
    const built = buildRows(sourceText)
    if (built.length === 0) {
      setError('No question text found. Paste the paper text, or extract it from a file first.')
      return
    }
    setRows(built)
  }

  async function onFile(file: File | undefined) {
    if (!file) return
    setError(null)
    setSaveResult(null)
    setMethodNote(null)
    setFileName(file.name)
    const prefix = normalizeSlug(file.name.replace(/\.[^.]+$/, ''))
    if (prefix) {
      setSlugPrefix(prefix)
      if (!paperTitle) setPaperTitle(prefix)
    }
    if (/\.txt$/i.test(file.name)) {
      setSourceText(await file.text())
      return
    }
    setExtracting(true)
    setProgress('Starting…')
    setProgressPct(0)
    try {
      const { extractTextFromFile } = await import('@/lib/ocr-engine')
      const result = await extractTextFromFile(file, (p) => {
        setProgress(p.message)
        setProgressPct(p.pages > 0 ? Math.round((p.page / p.pages) * 100) : 0)
      })
      setSourceText(result.text)
      const counts = new Map<string, number>()
      for (const page of result.pages) counts.set(page.method, (counts.get(page.method) ?? 0) + 1)
      setMethodNote(
        result.pages
          .map((p) => `Page ${p.page}: ${p.method === 'ocr' ? 'OCR (scanned)' : 'PDF text layer'}`)
          .join(' · ') || null,
      )
      void counts
      if (!result.text.trim()) {
        setError('No text could be read from this file. Try a clearer scan, or paste the paper text below.')
        return
      }
      const built = buildRows(result.text)
      setRows(built.length > 0 ? built : null)
      if (built.length === 0) setError('Text was read, but no numbered questions were found. Check the extracted text below and edit it, then Parse.')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Extraction failed.')
    } finally {
      setExtracting(false)
      setProgress('')
      setProgressPct(0)
    }
  }

  function useSample() {
    setError(null)
    setSaveResult(null)
    setSlugPrefix('sample-paper')
    setPaperTitle('Sample Paper 1')
    setFileName(null)
    setSourceText(SAMPLE_PAPER_TEXT)
    setMethodNote('Sample paper text (demo input — not saved anywhere).')
    setRows(buildRows(SAMPLE_PAPER_TEXT))
  }

  function applyMarkScheme() {
    if (!rows) return
    const answers = extractMarkSchemeAnswers(markSchemeText)
    if (answers.size === 0) {
      setError('No answers found in the mark-scheme text. Use lines like "1. 3" or "2(a) 6x - 5".')
      return
    }
    const drafts = rows.map((row) => ({
      number: row.number,
      stem: row.text,
      parts: (row.parts ?? []).map((p) => ({ label: p.label, text: p.text ?? '', marks: p.marks, suggestedAnswer: p.correctAnswer || undefined })),
      marks: row.marks,
      options: row.options ?? [],
      rawText: row.rawText,
      suggestedAnswer: row.correctAnswer || undefined,
      confidence: row.confidence,
      confidenceReasons: row.confidenceReasons,
    }))
    const applied = applyMarkSchemeAnswers(drafts, answers)
    let filled = 0
    setRows(
      rows.map((row, i) => {
        const next = applied[i]
        const parts = (row.parts ?? []).map((part, j) => {
          const suggestion = next.parts[j]?.suggestedAnswer
          if (suggestion && !part.correctAnswer.trim()) {
            filled++
            return { ...part, correctAnswer: suggestion }
          }
          return part
        })
        let correctAnswer = row.correctAnswer
        if (!correctAnswer.trim() && next.suggestedAnswer) {
          filled++
          correctAnswer = next.suggestedAnswer
        }
        if (!correctAnswer.trim() && parts[0]?.correctAnswer) correctAnswer = parts[0].correctAnswer
        return { ...row, parts, correctAnswer }
      }),
    )
    setError(filled === 0 ? 'Mark-scheme answers were found, but every matching field already had an answer.' : null)
    setSaveResult(null)
  }

  function updateRow(key: string, patch: Partial<EditableRow>) {
    setRows((prev) => prev?.map((row) => (row.key === key ? { ...row, ...patch } : row)) ?? null)
    setSaveResult(null)
  }

  function updatePart(key: string, label: string, patch: Partial<EditablePart>) {
    setRows((prev) =>
      prev?.map((row) =>
        row.key === key
          ? { ...row, parts: (row.parts ?? []).map((p) => (p.label === label ? { ...p, ...patch } : p)) }
          : row,
      ) ?? null,
    )
  }

  async function saveToSchema() {
    if (!rows) return
    const included = rows.filter((r) => r.included)
    if (included.length === 0) {
      setError('Tick at least one question to save.')
      return
    }
    const payloadRows = included.map(toPayloadRow)
    const errors: Record<string, string[]> = {}
    included.forEach((row, i) => {
      const problems = validateOcrJsonRow(payloadRows[i] as unknown as OcrQuestionJson)
      if (problems.length > 0) errors[row.key] = problems
    })
    setRowErrors(errors)
    if (Object.keys(errors).length > 0) {
      setError('Some questions still need a topic or a correct answer. Fix the rows marked below, or untick them.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const res = await fetch('/api/app/questions/import', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        // Batch provenance: every saved question links to the
        // source past paper this review was opened from. Rows
        // still need a topic + correct answer (checked above) and
        // nothing is published by saving — questions reach
        // students only through exam-access grants, as usual.
        body: JSON.stringify({
          format: 'json',
          data: JSON.stringify(payloadRows),
          confirm: true,
          ...(sourcePastPaperId ? { pastPaperId: sourcePastPaperId } : {}),
        }),
      })
      const json = await res.json().catch(() => null)
      if (!res.ok) throw new Error(json?.error ?? `Save failed (${res.status}).`)
      setSaveResult({ created: json.created, updated: json.updated, skipped: json.skipped })
      const failed = (json.rows ?? []).filter((r: { valid: boolean }) => !r.valid)
      if (failed.length > 0) {
        setError(
          `Saved with ${failed.length} row(s) rejected by the server: ` +
            failed.map((r: { slug: string; errors: string[] }) => `${r.slug}: ${r.errors.join('; ')}`).join(' | '),
        )
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Save failed.')
    } finally {
      setBusy(false)
    }
  }

  function downloadJson() {
    if (!rows) return
    const payloadRows = rows.filter((r) => r.included).map(toPayloadRow)
    const blob = new Blob([JSON.stringify(payloadRows, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${slugPrefix || 'paper'}-questions.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  /** Download the reviewed paper as a study-paper JSON document for /admin/import-learning-content. */
  function downloadPaperJson() {
    if (!rows) return
    const payloadRows = rows.filter((r) => r.included).map(toPayloadRow) as unknown as OcrQuestionJson[]
    const doc = ocrRowsToPaperDocument(payloadRows, {
      title: paperTitle || slugPrefix || 'paper',
      exam: paperExam,
      subject: paperSubject,
      year: paperYear,
    })
    const blob = new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${slugPrefix || 'paper'}-study-paper.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  async function copyJson() {
    if (!rows) return
    const payloadRows = rows.filter((r) => r.included).map(toPayloadRow)
    try {
      await navigator.clipboard.writeText(JSON.stringify(payloadRows, null, 2))
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setError('Could not access the clipboard in this browser — use Download JSON instead.')
    }
  }

  async function importJsonDirect(confirm: boolean) {
    setBusy(true)
    setError(null)
    setJsonResult(null)
    try {
      const res = await fetch('/api/app/questions/import', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ format: 'json', data: jsonText, confirm }),
      })
      const json = await res.json().catch(() => null)
      if (!res.ok) throw new Error(json?.error ?? `Import failed (${res.status}).`)
      if (confirm) {
        setJsonResult(`Saved: ${json.created} created, ${json.updated} updated, ${json.skipped} skipped.`)
      } else {
        const bad = (json.rows ?? []).filter((r: { valid: boolean }) => !r.valid)
        setJsonResult(
          `${json.counts.valid} valid, ${json.counts.invalid} with errors.` +
            (bad.length > 0 ? ` First problem: ${bad[0].slug}: ${bad[0].errors.join('; ')}` : ''),
        )
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Import failed.')
    } finally {
      setBusy(false)
    }
  }

  const includedCount = rows?.filter((r) => r.included).length ?? 0
  const step = saveResult ? 3 : rows ? 2 : 1
  const stepStyle = (n: number): React.CSSProperties => ({
    padding: '6px 12px',
    borderRadius: 999,
    fontSize: 13,
    fontWeight: step === n ? 700 : 400,
    background: step === n ? 'var(--theme-elevation-300)' : 'var(--theme-elevation-100)',
    border: '1px solid var(--theme-border-color)',
  })

  return (
    <div style={{ padding: 24, maxWidth: 980 }}>
      <h1>Extract questions from a past paper</h1>
      <p style={{ opacity: 0.75, fontSize: 13, maxWidth: 760 }}>
        Upload a past-paper PDF or a photo of a page, and the questions are read in the browser: digital PDFs
        use their text layer, scanned pages use OCR. Review every question, add the topic and the correct
        answer from the mark scheme, then save the questions into the <code>questions</code> collection or
        download them as JSON. Nothing is saved until you confirm. OCR never invents answers — a row
        without a topic or a correct answer cannot be saved.
      </p>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', margin: '16px 0' }} aria-label="Progress">
        <span style={stepStyle(1)}>1 · Source</span>
        <span aria-hidden="true">→</span>
        <span style={stepStyle(2)}>2 · Review</span>
        <span aria-hidden="true">→</span>
        <span style={stepStyle(3)}>3 · Save to schema / JSON</span>
      </div>

      <div style={cardStyle}>
        <h2 style={{ marginTop: 0, fontSize: 16 }}>Paper details</h2>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <label style={{ fontSize: 13 }}>
            Slug prefix{' '}
            <input value={slugPrefix} onChange={(e) => setSlugPrefix(normalizeSlug(e.target.value))} style={fieldStyle} />
          </label>
          <label style={{ fontSize: 13 }}>
            Paper slug (optional){' '}
            <input
              value={paperSlug}
              onChange={(e) => setPaperSlug(normalizeSlug(e.target.value))}
              placeholder="e.g. alevel-2024-p1"
              style={fieldStyle}
            />
          </label>
          <label style={{ fontSize: 13 }}>
            Default topic{' '}
            {topics.length > 0 ? (
              <select value={defaultTopic} onChange={(e) => setDefaultTopic(e.target.value)} style={fieldStyle}>
                <option value="">Choose later, per question</option>
                {topics.map((t) => (
                  <option key={t.id} value={t.slug}>
                    {t.name}
                  </option>
                ))}
              </select>
            ) : (
              <input
                value={defaultTopic}
                onChange={(e) => setDefaultTopic(e.target.value)}
                placeholder="topic slug"
                style={fieldStyle}
              />
            )}
          </label>
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault()
            setDragOver(true)
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault()
            setDragOver(false)
            void onFile(e.dataTransfer.files?.[0])
          }}
          style={{
            marginTop: 16,
            padding: 20,
            borderRadius: 10,
            border: `2px dashed ${dragOver ? 'var(--theme-text, #4f46e5)' : 'var(--theme-border-color)'}`,
            background: dragOver ? 'var(--theme-elevation-100)' : 'transparent',
            textAlign: 'center',
          }}
        >
          <p style={{ margin: '0 0 8px', fontSize: 14, fontWeight: 600 }}>
            Drop a past-paper PDF or photo here, or choose a file
          </p>
          <p style={{ margin: '0 0 12px', fontSize: 13, opacity: 0.75 }}>
            PDF, PNG, JPG or WebP. Digital PDFs read instantly from their text layer; scanned pages use OCR.
          </p>
          <input
            type="file"
            accept=".pdf,.png,.jpg,.jpeg,.webp,.txt"
            onChange={(e) => onFile(e.target.files?.[0])}
            disabled={extracting}
            style={fieldStyle}
            aria-label="Paper file (PDF or image)"
          />
          <button type="button" onClick={useSample} disabled={extracting} style={{ marginLeft: 12 }}>
            Try a sample paper
          </button>
          {fileName && (
            <p style={{ margin: '12px 0 0', fontSize: 13 }}>
              File: <strong>{fileName}</strong>{' '}
              <button
                type="button"
                onClick={() => {
                  setFileName(null)
                  setSourceText('')
                  setRows(null)
                }}
              >
                Clear
              </button>
            </p>
          )}
        </div>
        {extracting && (
          <>
            <p role="status" style={{ marginTop: 12 }}>
              {progress || 'Working…'} OCR can take a minute on a scanned page — leave this tab open.
            </p>
            <div
              role="progressbar"
              aria-valuenow={progressPct}
              aria-valuemin={0}
              aria-valuemax={100}
              style={{ height: 10, borderRadius: 5, background: 'var(--theme-elevation-300)', overflow: 'hidden', marginTop: 8 }}
            >
              <div style={{ height: '100%', width: `${progressPct}%`, background: '#4f46e5', transition: 'width 0.3s' }} />
            </div>
          </>
        )}
        {methodNote && (
          <p style={{ fontSize: 13, opacity: 0.75, marginTop: 12 }}>{methodNote}</p>
        )}
        {sourcePastPaperId && (
          <p style={{ fontSize: 13, opacity: 0.75, marginTop: 8 }}>
            Questions saved from this review will be linked to that past paper (provenance), so their
            source stays traceable. They are not published by saving.
          </p>
        )}

        <label style={{ display: 'block', fontWeight: 600, marginTop: 16, fontSize: 14 }}>
          Paper text
          <textarea
            value={sourceText}
            onChange={(e) => {
              setSourceText(e.target.value)
              setRows(null)
              setSaveResult(null)
            }}
            rows={10}
            spellCheck={false}
            placeholder="Extracted text appears here — or paste the paper text directly, one numbered question per line."
            style={{ ...fieldStyle, display: 'block', width: '100%', marginTop: 8, fontFamily: 'monospace', fontSize: 13 }}
          />
        </label>
        <div style={{ display: 'flex', gap: 12, marginTop: 12 }}>
          <button type="button" onClick={parseText} disabled={busy || extracting || !sourceText.trim()}>
            Parse questions from this text
          </button>
          {rows && (
            <button type="button" onClick={() => setRows(null)}>
              Back to source
            </button>
          )}
        </div>
      </div>

      {error && (
        <p role="alert" style={{ color: 'var(--theme-error-500, #b91c1c)', marginTop: 16 }}>
          {error}
        </p>
      )}

      {rows && (
        <>
          <div style={cardStyle}>
            <h2 style={{ marginTop: 0, fontSize: 16 }}>Mark scheme (optional)</h2>
            <p style={{ fontSize: 13, opacity: 0.75 }}>
              Paste the mark-scheme text (lines like <code>1. 3</code> or <code>2(a) 6x - 5</code>). Answers fill
              only empty answer fields — your edits are never overwritten.
            </p>
            <textarea
              value={markSchemeText}
              onChange={(e) => setMarkSchemeText(e.target.value)}
              rows={4}
              spellCheck={false}
              style={{ ...fieldStyle, display: 'block', width: '100%', fontFamily: 'monospace', fontSize: 13 }}
            />
            <button type="button" onClick={applyMarkScheme} disabled={!markSchemeText.trim()} style={{ marginTop: 12 }}>
              Apply mark-scheme answers
            </button>
          </div>

          <p role="status" style={{ marginTop: 16 }}>
            {rows.length} question(s) found, {includedCount} selected. Low-confidence rows need a careful check
            against the raw text shown under each question.
          </p>

          <div style={{ ...cardStyle, display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
            <strong style={{ fontSize: 14 }}>
              {includedCount} of {rows.length} selected
            </strong>
            <button type="button" onClick={saveToSchema} disabled={busy || includedCount === 0}>
              {busy ? 'Saving…' : `Save ${includedCount} question(s) to the schema`}
            </button>
            <button type="button" onClick={downloadJson} disabled={includedCount === 0}>
              Download JSON
            </button>
            <button type="button" onClick={copyJson} disabled={includedCount === 0}>
              {copied ? 'Copied!' : 'Copy JSON'}
            </button>
          </div>

          {rows.map((row) => {
            const conf = confidenceLabel(row.confidence)
            const errors = rowErrors[row.key] ?? []
            const liveWarnings = row.included
              ? validateOcrJsonRow(toPayloadRow(row) as unknown as OcrQuestionJson)
              : []
            return (
              <div key={row.key} style={{ ...cardStyle, opacity: row.included ? 1 : 0.6 }}>
                <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
                  <label style={{ fontWeight: 700 }}>
                    <input
                      type="checkbox"
                      checked={row.included}
                      onChange={(e) => updateRow(row.key, { included: e.target.checked })}
                    />{' '}
                    Question {row.number}
                  </label>
                  <span style={{ color: conf.color, fontSize: 13, fontWeight: 600 }}>{conf.text}</span>
                  <span style={{ fontSize: 13, opacity: 0.75 }}>{row.marks} mark(s)</span>
                  {rowErrors[row.key] && <span style={{ color: 'var(--theme-error-500, #b91c1c)', fontSize: 13 }}>Needs attention</span>}
                </div>
                {row.confidenceReasons.length > 0 && (
                  <p style={{ fontSize: 12, opacity: 0.75, margin: '8px 0 0' }}>{row.confidenceReasons.join(' ')}</p>
                )}
                {liveWarnings.length > 0 && (
                  <p style={{ fontSize: 13, color: 'var(--theme-warning-500, #b45309)', margin: '8px 0 0' }}>
                    Still needed: {liveWarnings.join(' ')}
                  </p>
                )}

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginTop: 12 }}>
                  <label style={{ fontSize: 13 }}>
                    Slug{' '}
                    <input value={row.slug} onChange={(e) => updateRow(row.key, { slug: normalizeSlug(e.target.value) })} style={{ ...fieldStyle, width: '100%' }} />
                  </label>
                  <label style={{ fontSize: 13 }}>
                    Topic{' '}
                    {topics.length > 0 ? (
                      <select value={row.topicSlug} onChange={(e) => updateRow(row.key, { topicSlug: e.target.value })} style={{ ...fieldStyle, width: '100%' }}>
                        <option value="">Choose a topic…</option>
                        {topics.map((t) => (
                          <option key={t.id} value={t.slug}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input value={row.topicSlug} onChange={(e) => updateRow(row.key, { topicSlug: e.target.value })} placeholder="topic slug" style={{ ...fieldStyle, width: '100%' }} />
                    )}
                  </label>
                </div>

                <label style={{ display: 'block', fontSize: 13, marginTop: 12 }}>
                  Question text (LaTeX allowed, as in the Questions collection)
                  <textarea
                    value={row.text}
                    onChange={(e) => updateRow(row.key, { text: e.target.value })}
                    rows={3}
                    style={{ ...fieldStyle, display: 'block', width: '100%', marginTop: 4, fontSize: 14 }}
                  />
                </label>

                <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 12 }}>
                  <label style={{ fontSize: 13 }}>
                    Answer type{' '}
                    <select value={row.answerType} onChange={(e) => updateRow(row.key, { answerType: e.target.value as EditableRow['answerType'] })} style={fieldStyle}>
                      <option value="numeric">Numeric</option>
                      <option value="mcq">Multiple choice</option>
                      <option value="algebraic">Algebraic</option>
                    </select>
                  </label>
                  <label style={{ fontSize: 13 }}>
                    Correct answer{row.answerType === 'mcq' ? ' (option id, e.g. b)' : ''}{' '}
                    <input value={row.correctAnswer} onChange={(e) => updateRow(row.key, { correctAnswer: e.target.value })} style={fieldStyle} />
                  </label>
                  <label style={{ fontSize: 13 }}>
                    Marks{' '}
                    <input type="number" min={1} value={row.marks} onChange={(e) => updateRow(row.key, { marks: Math.max(1, Number(e.target.value) || 1) })} style={{ ...fieldStyle, width: 72 }} />
                  </label>
                  <label style={{ fontSize: 13 }}>
                    Difficulty{' '}
                    <select value={row.difficulty} onChange={(e) => updateRow(row.key, { difficulty: e.target.value as EditableRow['difficulty'] })} style={fieldStyle}>
                      <option value="easy">Easy</option>
                      <option value="medium">Medium</option>
                      <option value="hard">Hard</option>
                    </select>
                  </label>
                  <label style={{ fontSize: 13 }}>
                    Command word{' '}
                    <select value={row.commandWord ?? ''} onChange={(e) => updateRow(row.key, { commandWord: (e.target.value || undefined) as EditableRow['commandWord'] })} style={fieldStyle}>
                      {COMMAND_WORDS.map((w) => (
                        <option key={w} value={w}>
                          {w || 'Not set'}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label style={{ fontSize: 13 }}>
                    Est. minutes{' '}
                    <input type="number" min={1} value={row.estimatedMinutes ?? ''} onChange={(e) => updateRow(row.key, { estimatedMinutes: Number(e.target.value) || undefined })} style={{ ...fieldStyle, width: 72 }} />
                  </label>
                  <label style={{ fontSize: 13 }}>
                    Skills (comma-separated){' '}
                    <input value={row.skillsText} onChange={(e) => updateRow(row.key, { skillsText: e.target.value })} placeholder="e.g. factorising, power rule" style={fieldStyle} />
                  </label>
                </div>

                {row.options && row.options.length > 0 && (
                  <div style={{ marginTop: 12 }}>
                    <p style={{ fontSize: 13, fontWeight: 600, margin: '0 0 8px' }}>MCQ options</p>
                    {row.options.map((opt, i) => (
                      <div key={opt.optionId} style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
                        <input
                          value={opt.optionId}
                          onChange={(e) => {
                            const next = [...row.options!]
                            next[i] = { ...next[i], optionId: e.target.value }
                            updateRow(row.key, { options: next })
                          }}
                          style={{ ...fieldStyle, width: 56 }}
                          aria-label="Option id"
                        />
                        <input
                          value={opt.label}
                          onChange={(e) => {
                            const next = [...row.options!]
                            next[i] = { ...next[i], label: e.target.value }
                            updateRow(row.key, { options: next })
                          }}
                          style={{ ...fieldStyle, flex: 1 }}
                          aria-label="Option label"
                        />
                      </div>
                    ))}
                  </div>
                )}

                {row.parts && row.parts.length > 0 && (
                  <div style={{ marginTop: 12 }}>
                    <p style={{ fontSize: 13, fontWeight: 600, margin: '0 0 8px' }}>
                      Parts — each part has its own answer, marks and marking, under the shared stem above.
                    </p>
                    {row.parts.map((part) => (
                      <div key={part.label} style={{ borderTop: '1px solid var(--theme-border-color)', paddingTop: 12, marginTop: 12 }}>
                        <p style={{ fontWeight: 600, margin: '0 0 8px' }}>Part ({part.label})</p>
                        <textarea
                          value={part.text ?? ''}
                          onChange={(e) => updatePart(row.key, part.label, { text: e.target.value })}
                          rows={2}
                          style={{ ...fieldStyle, display: 'block', width: '100%', fontSize: 14 }}
                        />
                        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 8 }}>
                          <label style={{ fontSize: 13 }}>
                            Correct answer{' '}
                            <input value={part.correctAnswer} onChange={(e) => updatePart(row.key, part.label, { correctAnswer: e.target.value })} style={fieldStyle} />
                          </label>
                          <label style={{ fontSize: 13 }}>
                            Marks{' '}
                            <input type="number" min={1} value={part.marks} onChange={(e) => updatePart(row.key, part.label, { marks: Math.max(1, Number(e.target.value) || 1) })} style={{ ...fieldStyle, width: 72 }} />
                          </label>
                          <label style={{ fontSize: 13 }}>
                            Answer type{' '}
                            <select value={part.answerType} onChange={(e) => updatePart(row.key, part.label, { answerType: e.target.value as EditablePart['answerType'] })} style={fieldStyle}>
                              <option value="numeric">Numeric</option>
                              <option value="mcq">Multiple choice</option>
                              <option value="algebraic">Algebraic</option>
                            </select>
                          </label>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {errors.length > 0 && (
                  <ul style={{ color: 'var(--theme-error-500, #b91c1c)', fontSize: 13, marginTop: 12 }}>
                    {errors.map((msg) => (
                      <li key={msg}>{msg}</li>
                    ))}
                  </ul>
                )}

                <details style={{ marginTop: 12 }}>
                  <summary style={{ fontSize: 13, cursor: 'pointer' }}>Raw extracted text for this question</summary>
                  <pre style={{ whiteSpace: 'pre-wrap', fontSize: 12, opacity: 0.8, marginTop: 8 }}>{row.rawText}</pre>
                </details>
              </div>
            )
          })}

          <div style={{ ...cardStyle, display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
            <button type="button" onClick={saveToSchema} disabled={busy || includedCount === 0}>
              {busy ? 'Saving…' : `Save ${includedCount} question(s) to the schema`}
            </button>
            <button type="button" onClick={downloadJson} disabled={includedCount === 0}>
              Download JSON
            </button>
            <button type="button" onClick={copyJson} disabled={includedCount === 0}>
              {copied ? 'Copied!' : 'Copy JSON'}
            </button>
            <span style={{ fontSize: 13, opacity: 0.75 }}>
              Saving upserts by slug, like <a href="/admin/import">/admin/import</a>: existing questions are
              updated, new ones created. The JSON uses the same shape as the seed files.
            </span>
          </div>

          <div style={cardStyle}>
            <h3 style={{ marginTop: 0, fontSize: 15 }}>Also export as a study paper</h3>
            <p style={{ fontSize: 13, opacity: 0.75 }}>
              The same reviewed questions, as a <code>paper</code>-kind learning-content JSON document. Import
              it at <a href="/admin/import-learning-content">/admin/import-learning-content</a> and it renders
              as an interactive past paper in <code>/app/study</code>, placed under its subject by matching
              the exam and subject names to the curriculum. Paper documents carry no answer keys — marking
              lives in the questions saved above.
            </p>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'end' }}>
              <label style={{ fontSize: 13 }}>
                Paper title{' '}
                <input value={paperTitle} onChange={(e) => setPaperTitle(e.target.value)} placeholder={slugPrefix || 'paper'} style={fieldStyle} />
              </label>
              <label style={{ fontSize: 13 }}>
                Exam label{' '}
                <input value={paperExam} onChange={(e) => setPaperExam(e.target.value)} placeholder="e.g. A-Level" style={fieldStyle} />
              </label>
              <label style={{ fontSize: 13 }}>
                Subject name{' '}
                <input value={paperSubject} onChange={(e) => setPaperSubject(e.target.value)} placeholder="e.g. Mathematics" style={fieldStyle} />
              </label>
              <label style={{ fontSize: 13 }}>
                Year{' '}
                <input type="number" value={paperYear} onChange={(e) => setPaperYear(Number(e.target.value) || new Date().getFullYear())} style={{ ...fieldStyle, width: 88 }} />
              </label>
              <button
                type="button"
                onClick={downloadPaperJson}
                disabled={includedCount === 0 || !paperExam.trim() || !paperSubject.trim() || !(paperTitle || slugPrefix)}
              >
                Download study-paper JSON
              </button>
            </div>
          </div>
          {saveResult && (
            <p role="status" style={{ color: 'var(--theme-success-500, #15803d)', marginTop: 12 }}>
              Saved: {saveResult.created} created, {saveResult.updated} updated, {saveResult.skipped} skipped.
              The questions are now in the Questions collection and reach students through exam-access grants.
            </p>
          )}
        </>
      )}

      <div style={cardStyle}>
        <h2 style={{ marginTop: 0, fontSize: 16 }}>Already have JSON? Add it directly</h2>
        <p style={{ fontSize: 13, opacity: 0.75 }}>
          Paste questions in the importer JSON shape (slug, topicSlug, text, answerType, correctAnswer, marks,
          difficulty, …). Preview validates every row first; nothing is saved until you confirm. This is the
          same JSON the Download button above produces, and the same shape the seed files use.
        </p>
        <textarea
          value={jsonText}
          onChange={(e) => {
            setJsonText(e.target.value)
            setJsonResult(null)
          }}
          rows={6}
          spellCheck={false}
          placeholder='[{"slug":"example-question","topicSlug":"algebra","text":"Solve $x + 2 = 5$.","answerType":"numeric","correctAnswer":"3","marks":1,"difficulty":"easy"}]'
          style={{ ...fieldStyle, display: 'block', width: '100%', fontFamily: 'monospace', fontSize: 13 }}
        />
        <div style={{ display: 'flex', gap: 12, marginTop: 12, flexWrap: 'wrap' }}>
          <button type="button" onClick={() => importJsonDirect(false)} disabled={busy || !jsonText.trim()}>
            Preview JSON
          </button>
          <button type="button" onClick={() => importJsonDirect(true)} disabled={busy || !jsonText.trim()}>
            Confirm and save to the schema
          </button>
        </div>
        {jsonResult && (
          <p role="status" style={{ marginTop: 12 }}>
            {jsonResult}
          </p>
        )}
        <p style={{ fontSize: 13, marginTop: 12 }}>
          Prefer editing in the collection itself? Questions live in the schema at{' '}
          <a href="/admin/collections/questions">/admin/collections/questions</a>.
        </p>
      </div>
    </div>
  )
}
