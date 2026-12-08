'use client'

import React from 'react'
import { z } from 'zod'

import { formatDate } from '@/lib/format-date'

/**
 * Create-organization wizard for super admins, at /admin/create-organization
 * (registered by the coordinator in payload.config.ts — this file is only
 * the view component). Multi-step: organization details → first orgAdmin
 * email → exam access → review → create. Uses plain HTML + inline styles,
 * like the other admin views, because the Payload admin shell does not
 * carry the frontend Tailwind tokens.
 *
 * The orgAdmin step collects an email only: creating the
 * organization sends that address an orgAdmin invite, and the
 * orgAdmin sets their password by accepting it.
 */

const inputStyle: React.CSSProperties = {
  display: 'block',
  width: '100%',
  marginTop: 4,
  padding: '8px 10px',
  fontSize: 14,
  border: '1px solid var(--theme-border-color)',
  borderRadius: 6,
  background: 'var(--theme-elevation-0)',
  color: 'inherit',
}

const labelStyle: React.CSSProperties = { display: 'block', fontWeight: 600, fontSize: 14, marginTop: 16 }
const helpStyle: React.CSSProperties = { fontSize: 13, color: 'var(--theme-elevation-600)', marginTop: 4 }
const errorStyle: React.CSSProperties = { color: 'var(--theme-error-500)', fontSize: 13, marginTop: 4 }
const buttonStyle: React.CSSProperties = {
  padding: '8px 16px',
  fontSize: 14,
  borderRadius: 6,
  border: '1px solid var(--theme-border-color)',
  background: 'var(--theme-elevation-0)',
  cursor: 'pointer',
}
const primaryButtonStyle: React.CSSProperties = { ...buttonStyle, background: '#4f46e5', color: '#fff', borderColor: '#4f46e5' }

const detailsSchema = z.object({
  name: z.string().min(1, 'Organization name is required.').max(100),
  type: z.enum(['institute', 'independentTeacher']),
  contactEmail: z.string().email('Enter a valid contact email address.'),
  notes: z.string().max(2000).optional(),
})

const orgAdminSchema = z.object({
  orgAdminEmail: z.string().email('Enter a valid email address for the first orgAdmin.'),
})

const grantSchema = z
  .object({
    qualificationId: z.string().min(1, 'Choose a qualification.'),
    boardId: z.string().min(1, 'Choose a board.'),
    subjectId: z.string().min(1, 'Choose a subject.'),
    seatLimit: z.number().int().min(1, 'Seat limit must be at least 1.').max(10000),
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Start date must be YYYY-MM-DD.'),
    endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'End date must be YYYY-MM-DD.'),
  })
  .refine((v) => new Date(v.endDate) >= new Date(v.startDate), {
    message: 'End date must be on or after the start date.',
    path: ['endDate'],
  })

interface CurriculumOption {
  id: string
  name: string
  qualificationId?: string | null
  boardId?: string | null
}

interface CreatedOrg {
  organization: { id: string; name: string; slug: string; type: string; contactEmail: string }
  grant: { id: string; seatLimit: number; startDate: string; endDate: string } | null
  orgAdmin: { email: string; inviteCreated: boolean; reason: string }
}

/** Mirrors normalizeSlug in src/lib/import-mapper.ts (shown as a preview only). */
function slugPreview(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

function isoDatePlusDays(days: number): string {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
}

async function fetchCollection(slug: string): Promise<{ docs: any[] }> {
  const res = await fetch(`/api/${slug}?limit=200&depth=0`, { credentials: 'include' })
  if (!res.ok) throw new Error(`Could not load ${slug} (${res.status}). Sign in as a super admin.`)
  return res.json()
}

const STEP_LABELS = ['Organization details', 'First orgAdmin', 'Exam access', 'Review']

export function OrgWizardForm() {
  const [step, setStep] = React.useState(0)
  const [name, setName] = React.useState('')
  const [type, setType] = React.useState<'institute' | 'independentTeacher'>('institute')
  const [contactEmail, setContactEmail] = React.useState('')
  const [notes, setNotes] = React.useState('')
  const [orgAdminEmail, setOrgAdminEmail] = React.useState('')
  const [grantEnabled, setGrantEnabled] = React.useState(true)
  const [qualificationId, setQualificationId] = React.useState('')
  const [boardId, setBoardId] = React.useState('')
  const [subjectId, setSubjectId] = React.useState('')
  const [seatLimit, setSeatLimit] = React.useState(10)
  const [startDate, setStartDate] = React.useState(() => isoDatePlusDays(0))
  const [endDate, setEndDate] = React.useState(() => isoDatePlusDays(365))
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({})
  const [options, setOptions] = React.useState<{
    qualifications: CurriculumOption[]
    boards: CurriculumOption[]
    subjects: CurriculumOption[]
  } | null>(null)
  const [optionsError, setOptionsError] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState(false)
  const [submitError, setSubmitError] = React.useState<string | null>(null)
  const [created, setCreated] = React.useState<CreatedOrg | null>(null)

  React.useEffect(() => {
    ;(async () => {
      try {
        const [quals, boards, subjects] = await Promise.all([
          fetchCollection('qualifications'),
          fetchCollection('boards'),
          fetchCollection('subjects'),
        ])
        const relId = (v: unknown): string | null =>
          v == null ? null : String(typeof v === 'object' ? (v as { id?: unknown }).id ?? v : v)
        setOptions({
          qualifications: quals.docs.map((d: any) => ({ id: String(d.id), name: d.name })),
          boards: boards.docs.map((d: any) => ({
            id: String(d.id),
            name: d.name,
            qualificationId: relId(d.qualification),
          })),
          subjects: subjects.docs.map((d: any) => ({
            id: String(d.id),
            name: d.name,
            qualificationId: relId(d.qualification),
            boardId: relId(d.board),
          })),
        })
      } catch (e) {
        setOptionsError(e instanceof Error ? e.message : 'Could not load the curriculum options.')
      }
    })()
  }, [])

  const boardsForQual = (options?.boards ?? []).filter((b) => b.qualificationId === qualificationId)
  const subjectsForQual = (options?.subjects ?? []).filter(
    (s) => s.qualificationId === qualificationId && (!s.boardId || !boardId || s.boardId === boardId),
  )
  const chosenSubject = subjectsForQual.find((s) => s.id === subjectId)

  function validateStep(next: number): boolean {
    const errors: Record<string, string> = {}
    if (step === 0) {
      const parsed = detailsSchema.safeParse({ name, type, contactEmail, notes: notes || undefined })
      if (!parsed.success) for (const issue of parsed.error.issues) errors[String(issue.path[0])] = issue.message
    } else if (step === 1) {
      const parsed = orgAdminSchema.safeParse({ orgAdminEmail })
      if (!parsed.success) for (const issue of parsed.error.issues) errors[String(issue.path[0])] = issue.message
    } else if (step === 2 && grantEnabled) {
      const parsed = grantSchema.safeParse({ qualificationId, boardId, subjectId, seatLimit, startDate, endDate })
      if (!parsed.success) for (const issue of parsed.error.issues) errors[String(issue.path[0])] = issue.message
    }
    setFieldErrors(errors)
    if (Object.keys(errors).length > 0) return false
    setStep(next)
    return true
  }

  async function create() {
    setBusy(true)
    setSubmitError(null)
    try {
      const res = await fetch('/api/app/admin/organizations', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          type,
          contactEmail,
          notes: notes || undefined,
          orgAdminEmail,
          grant: grantEnabled
            ? { qualificationId, boardId, subjectId, seatLimit, startDate, endDate }
            : null,
        }),
      })
      const json = await res.json().catch(() => null)
      if (!res.ok) throw new Error(json?.error ?? `Creation failed (${res.status}).`)
      setCreated(json as CreatedOrg)
    } catch (e) {
      setSubmitError(e instanceof Error ? e.message : 'Creation failed.')
    } finally {
      setBusy(false)
    }
  }

  function reset() {
    setStep(0)
    setName('')
    setContactEmail('')
    setNotes('')
    setOrgAdminEmail('')
    setGrantEnabled(true)
    setQualificationId('')
    setBoardId('')
    setSubjectId('')
    setSeatLimit(10)
    setFieldErrors({})
    setSubmitError(null)
    setCreated(null)
  }

  if (created) {
    return (
      <div style={{ padding: 24, maxWidth: 960 }}>
        <h1>Organization created</h1>
        <p>
          <strong>{created.organization.name}</strong> ({created.organization.type === 'institute' ? 'Institute' : 'Independent teacher'})
          {created.grant
            ? ` now has exam access with ${created.grant.seatLimit} seats, ${formatDate(created.grant.startDate)} to ${formatDate(created.grant.endDate)}.`
            : ' was created without exam access — add a grant from the Exam Access collection when ready.'}
        </p>
        {created.orgAdmin.inviteCreated ? (
          <div style={{ border: '1px solid var(--theme-success-500, #059669)', background: 'var(--theme-elevation-50, #ecfdf5)', borderRadius: 8, padding: 16, marginTop: 16 }}>
            <p style={{ fontWeight: 600, margin: 0 }}>OrgAdmin invite sent</p>
            <p style={{ margin: '8px 0 0' }}>
              An invite was emailed to {created.orgAdmin.email}. They set their password by accepting the
              link (it expires in 7 days); the invite can be resent from the admin panel if needed.
            </p>
          </div>
        ) : (
          <div style={{ border: '1px solid var(--theme-warning-500, #f59e0b)', background: 'var(--theme-elevation-50, #fffbeb)', borderRadius: 8, padding: 16, marginTop: 16 }}>
            <p style={{ fontWeight: 600, margin: 0 }}>OrgAdmin invite not sent</p>
            <p style={{ margin: '8px 0 0' }}>{created.orgAdmin.reason}</p>
            <p style={{ margin: '8px 0 0' }}>
              Create the account for {created.orgAdmin.email} in{' '}
              <a href="/admin/collections/users/create">Users</a> (role: Organization Admin, organization:{' '}
              {created.organization.name}).
            </p>
          </div>
        )}
        <p style={{ marginTop: 16 }}>
          <a href={`/admin/collections/organizations/${created.organization.id}`}>Open the organization in the admin panel</a>
          {' · '}
          <a href="/admin/collections/examAccess">Exam Access</a>
        </p>
        <button type="button" style={{ ...buttonStyle, marginTop: 8 }} onClick={reset}>
          Create another organization
        </button>
      </div>
    )
  }

  return (
    <div style={{ padding: 24, maxWidth: 960 }}>
      <h1>Create organization</h1>
      <p>
        Create an institute or independent teacher, grant exam access, and record the first orgAdmin&apos;s
        email. The organization and grant are saved only when you confirm on the review step.
      </p>
      <ol style={{ display: 'flex', gap: 12, flexWrap: 'wrap', listStyle: 'none', padding: 0, margin: '16px 0' }}>
        {STEP_LABELS.map((label, i) => (
          <li key={label} aria-current={step === i ? 'step' : undefined} style={{ fontWeight: step === i ? 700 : 400 }}>
            {i + 1}. {label}
            {i < STEP_LABELS.length - 1 && <span aria-hidden="true"> → </span>}
          </li>
        ))}
      </ol>

      {optionsError && (
        <p role="alert" style={errorStyle}>
          {optionsError}
        </p>
      )}

      {step === 0 && (
        <div>
          <label style={labelStyle}>
            Organization name
            <input style={inputStyle} id="org-name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="organization" />
          </label>
          {fieldErrors.name && <p role="alert" style={errorStyle}>{fieldErrors.name}</p>}
          {name.trim() && (
            <p style={helpStyle}>URL identifier: {slugPreview(name) || '—'} (generated from the name).</p>
          )}
          <label style={labelStyle}>
            Type
            <select
              style={inputStyle}
              id="org-type"
              value={type}
              onChange={(e) => setType(e.target.value as 'institute' | 'independentTeacher')}
            >
              <option value="institute">Institute</option>
              <option value="independentTeacher">Independent teacher</option>
            </select>
          </label>
          {type === 'independentTeacher' && (
            <p style={helpStyle}>An independent teacher is the organization&apos;s only staff member; teacher invites are not allowed for this type.</p>
          )}
          <label style={labelStyle}>
            Contact email
            <input style={inputStyle} id="org-contact-email" type="email" value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} autoComplete="email" />
          </label>
          {fieldErrors.contactEmail && <p role="alert" style={errorStyle}>{fieldErrors.contactEmail}</p>}
          <label style={labelStyle}>
            Notes (optional)
            <textarea style={inputStyle} id="org-notes" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </label>
          {fieldErrors.notes && <p role="alert" style={errorStyle}>{fieldErrors.notes}</p>}
        </div>
      )}

      {step === 1 && (
        <div>
          <label style={labelStyle}>
            First orgAdmin email
            <input style={inputStyle} id="org-admin-email" type="email" value={orgAdminEmail} onChange={(e) => setOrgAdminEmail(e.target.value)} autoComplete="email" />
          </label>
          {fieldErrors.orgAdminEmail && <p role="alert" style={errorStyle}>{fieldErrors.orgAdminEmail}</p>}
          <p style={helpStyle}>
            This is the person who will administer the organization. The email must not already belong to an
            account. Creating the organization emails them an orgAdmin invite.
          </p>
        </div>
      )}

      {step === 2 && (
        <div>
          <label style={{ ...labelStyle, display: 'flex', gap: 8, alignItems: 'center' }}>
            <input type="checkbox" checked={grantEnabled} onChange={(e) => setGrantEnabled(e.target.checked)} />
            Add exam access now
          </label>
          {grantEnabled ? (
            <>
              <label style={labelStyle}>
                Qualification
                <select
                  style={inputStyle}
                  id="grant-qualification"
                  value={qualificationId}
                  onChange={(e) => {
                    setQualificationId(e.target.value)
                    setBoardId('')
                    setSubjectId('')
                  }}
                  disabled={!options}
                >
                  <option value="">Choose a qualification</option>
                  {(options?.qualifications ?? []).map((q) => (
                    <option key={q.id} value={q.id}>{q.name}</option>
                  ))}
                </select>
              </label>
              {fieldErrors.qualificationId && <p role="alert" style={errorStyle}>{fieldErrors.qualificationId}</p>}
              <label style={labelStyle}>
                Board
                <select
                  style={inputStyle}
                  id="grant-board"
                  value={boardId}
                  onChange={(e) => {
                    setBoardId(e.target.value)
                    setSubjectId('')
                  }}
                  disabled={!qualificationId}
                >
                  <option value="">Choose a board</option>
                  {boardsForQual.map((b) => (
                    <option key={b.id} value={b.id}>{b.name}</option>
                  ))}
                </select>
              </label>
              {fieldErrors.boardId && <p role="alert" style={errorStyle}>{fieldErrors.boardId}</p>}
              <label style={labelStyle}>
                Subject
                <select style={inputStyle} id="grant-subject" value={subjectId} onChange={(e) => setSubjectId(e.target.value)} disabled={!boardId}>
                  <option value="">Choose a subject</option>
                  {subjectsForQual.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              </label>
              {fieldErrors.subjectId && <p role="alert" style={errorStyle}>{fieldErrors.subjectId}</p>}
              <label style={labelStyle}>
                Seat limit
                <input
                  style={inputStyle}
                  id="grant-seats"
                  type="number"
                  min={1}
                  max={10000}
                  value={seatLimit}
                  onChange={(e) => setSeatLimit(Number(e.target.value))}
                />
              </label>
              {fieldErrors.seatLimit && <p role="alert" style={errorStyle}>{fieldErrors.seatLimit}</p>}
              <p style={helpStyle}>Maximum active students for this grant. New student invites are blocked at the limit.</p>
              <label style={labelStyle}>
                Start date
                <input style={inputStyle} id="grant-start" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
              </label>
              {fieldErrors.startDate && <p role="alert" style={errorStyle}>{fieldErrors.startDate}</p>}
              <label style={labelStyle}>
                End date
                <input style={inputStyle} id="grant-end" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
              </label>
              {fieldErrors.endDate && <p role="alert" style={errorStyle}>{fieldErrors.endDate}</p>}
            </>
          ) : (
            <p style={helpStyle}>No grant will be created. Students will have no exam access until a grant is added.</p>
          )}
        </div>
      )}

      {step === 3 && (
        <div>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
            <tbody>
              <tr><th style={{ textAlign: 'left', padding: '6px 8px 6px 0' }}>Organization</th><td>{name}</td></tr>
              <tr><th style={{ textAlign: 'left', padding: '6px 8px 6px 0' }}>Type</th><td>{type === 'institute' ? 'Institute' : 'Independent teacher'}</td></tr>
              <tr><th style={{ textAlign: 'left', padding: '6px 8px 6px 0' }}>Contact email</th><td>{contactEmail}</td></tr>
              {notes && <tr><th style={{ textAlign: 'left', padding: '6px 8px 6px 0' }}>Notes</th><td>{notes}</td></tr>}
              <tr><th style={{ textAlign: 'left', padding: '6px 8px 6px 0' }}>First orgAdmin</th><td>{orgAdminEmail}</td></tr>
              <tr>
                <th style={{ textAlign: 'left', padding: '6px 8px 6px 0' }}>Exam access</th>
                <td>
                  {grantEnabled
                    ? `${chosenSubject?.name ?? 'Subject'} · ${seatLimit} seats · ${formatDate(startDate)} to ${formatDate(endDate)}`
                    : 'None — no grant will be created.'}
                </td>
              </tr>
            </tbody>
          </table>
          <p style={{ ...helpStyle, marginTop: 12 }}>
            An orgAdmin invite will be emailed to {orgAdminEmail} when the organization is created; they
            set their password by accepting it (the link expires in 7 days).
          </p>
          {submitError && (
            <p role="alert" style={errorStyle}>{submitError}</p>
          )}
        </div>
      )}

      <div style={{ display: 'flex', gap: 12, marginTop: 24 }}>
        {step > 0 && (
          <button type="button" style={buttonStyle} onClick={() => setStep(step - 1)} disabled={busy}>
            Back
          </button>
        )}
        {step < 3 && (
          <button type="button" style={primaryButtonStyle} onClick={() => validateStep(step + 1)}>
            Continue
          </button>
        )}
        {step === 3 && (
          <button type="button" style={primaryButtonStyle} onClick={create} disabled={busy}>
            {busy ? 'Creating…' : 'Create organization'}
          </button>
        )}
      </div>
    </div>
  )
}
