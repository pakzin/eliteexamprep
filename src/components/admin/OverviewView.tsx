'use client'

import React from 'react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { formatDate } from '@/lib/format-date'

/**
 * Super-admin overview dashboard (Portal 1), at /admin and
 * /admin/overview.
 *
 * Every figure is a live count from the Payload REST API — there is
 * no hardcoded or sample data. Seats are shown per organization as
 * active students against the SMALLEST active grant seat limit,
 * which is the limit seat enforcement actually applies (see
 * `enforceSeatLimit` in src/lib/access-rules.ts, fed the minimum
 * grant limit by the invite route). Summing seat limits across an
 * organization's per-subject grants would overstate its seats and
 * is deliberately not done.
 *
 * Styling is inline with Payload's own theme variables
 * (`--theme-elevation-*`, `--theme-border-color`): the admin panel
 * does not load the frontend globals.css, so Tailwind/shadcn
 * classes (including the Phase 1 StatCard) render unstyled here.
 * The stat cards below mirror StatCard's layout (label, large
 * tabular value, description) and the chart is Recharts, as on the
 * student/teacher surfaces.
 */

interface OrgDoc {
  id: string
  name: string
  type: string
  status: string
}
interface GrantDoc {
  id: string
  organization: string | OrgDoc
  subject: string | { name?: string }
  seatLimit: number
  endDate: string
  isActive: boolean
}
interface AttemptDoc {
  user: string | { id?: string }
  attemptedAt: string
}
interface UserDoc {
  id: string
  name: string
  email: string
  role: string
  status: string
  organization: string | OrgDoc | null
  createdAt: string
}

async function fetchCollection<T>(path: string, params: Record<string, string>): Promise<{ docs: T[]; totalDocs: number }> {
  const query = new URLSearchParams({ ...params, depth: '0' })
  const res = await fetch(`/api/${path}?${query.toString()}`, { credentials: 'include' })
  if (!res.ok) throw new Error(`Could not load ${path} (${res.status}). Sign in as a super admin.`)
  return res.json()
}

async function fetchRecentSignups(): Promise<UserDoc[]> {
  const query = new URLSearchParams({ limit: '10', sort: '-createdAt', depth: '1' })
  const res = await fetch(`/api/users?${query.toString()}`, { credentials: 'include' })
  if (!res.ok) throw new Error(`Could not load recent signups (${res.status}).`)
  const json = await res.json()
  return json.docs as UserDoc[]
}

const card: React.CSSProperties = {
  background: 'var(--theme-elevation-100)',
  border: '1px solid var(--theme-border-color)',
  borderRadius: 12,
  padding: 16,
  minWidth: 160,
  flex: '1 1 160px',
}

export default function OverviewView() {
  const [data, setData] = React.useState<{
    orgs: OrgDoc[]
    studentTotal: number
    studentsByOrg: Record<string, number>
    grants: GrantDoc[]
    attempts: AttemptDoc[]
    signups: UserDoc[]
    subjects: { id: string; name: string }[]
  } | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const [reloadKey, setReloadKey] = React.useState(0)

  React.useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString()
        const [orgs, students, grants, attempts, signups, subjects] = await Promise.all([
          fetchCollection<OrgDoc>('organizations', { limit: '100' }),
          fetchCollection<any>('users', {
            limit: '1000',
            'where[role][equals]': 'student',
            'where[status][equals]': 'active',
          }),
          fetchCollection<GrantDoc>('examAccess', { limit: '100' }),
          fetchCollection<AttemptDoc>('attempts', {
            limit: '2000',
            'where[attemptedAt][greater_than_equal]': thirtyDaysAgo,
          }),
          fetchRecentSignups(),
          fetchCollection<{ id: string; name: string }>('subjects', { limit: '500' }),
        ])
        if (cancelled) return
        const byOrg: Record<string, number> = {}
        for (const s of students.docs as any[]) {
          const orgId = typeof s.organization === 'object' ? s.organization?.id : s.organization
          if (orgId) byOrg[String(orgId)] = (byOrg[String(orgId)] ?? 0) + 1
        }
        setData({
          orgs: orgs.docs,
          studentTotal: students.totalDocs,
          studentsByOrg: byOrg,
          grants: grants.docs,
          attempts: attempts.docs,
          signups,
          subjects: subjects.docs,
        })
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Could not load the overview.')
      }
    })()
    return () => {
      cancelled = true
    }
  }, [reloadKey])

  if (error) {
    return (
      <div style={{ padding: 24, maxWidth: 960 }}>
        <h1>Overview</h1>
        <div role="alert" style={{ ...card, marginTop: 16 }}>
          <p style={{ margin: 0 }}>{error}</p>
          <button type="button" style={{ marginTop: 12 }} onClick={() => { setError(null); setData(null); setReloadKey((k) => k + 1) }}>
            Try again
          </button>
        </div>
      </div>
    )
  }
  if (!data) {
    return (
      <div style={{ padding: 24, maxWidth: 960 }}>
        <h1>Overview</h1>
        <p>Loading…</p>
      </div>
    )
  }

  const institutes = data.orgs.filter((o) => o.type === 'institute').length
  const independents = data.orgs.filter((o) => o.type === 'independentTeacher').length
  const now = Date.now()
  const expiring = data.grants.filter((g) => {
    const end = new Date(g.endDate).getTime()
    return g.isActive && end >= now && end <= now + 30 * 24 * 60 * 60 * 1000
  })
  const orgName = (org: string | OrgDoc): string => {
    if (typeof org === 'object') return org.name ?? String(org.id)
    return data.orgs.find((o) => String(o.id) === String(org))?.name ?? String(org)
  }
  const subjectName = (subject: string | { name?: string }): string => {
    if (typeof subject === 'object') return subject.name ?? ''
    return data.subjects.find((s) => String(s.id) === String(subject))?.name ?? String(subject)
  }

  // Attempts per day over the last 30 days (UTC date buckets, as
  // before). Values are printed in the tooltip and summarised in
  // text, so colour is never the only signal.
  const perDay: { label: string; count: number }[] = []
  for (let i = 29; i >= 0; i--) {
    const day = new Date(now - i * 24 * 60 * 60 * 1000)
    const key = day.toISOString().slice(0, 10)
    perDay.push({
      label: formatDate(day.toISOString()),
      count: data.attempts.filter((a) => a.attemptedAt.slice(0, 10) === key).length,
    })
  }
  const weekAgo = now - 7 * 24 * 60 * 60 * 1000
  const weeklyActive = new Set(
    data.attempts
      .filter((a) => new Date(a.attemptedAt).getTime() >= weekAgo)
      .map((a) => String(typeof a.user === 'object' ? a.user?.id : a.user)),
  ).size
  const totalAttempts = data.attempts.length
  const maxDay = Math.max(0, ...perDay.map((d) => d.count))

  return (
    <div style={{ padding: 24, maxWidth: 960 }}>
      <h1>Overview</h1>
      <p style={{ opacity: 0.75, fontSize: 13 }}>
        Organizations, students, seats and expiring grants across the platform. All figures are live counts.
      </p>

      <div style={{ ...card, marginTop: 16 }}>
        <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8 }}>Content tools</div>
        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 13 }}>
          <a href="/admin/ocr">Extract questions from a past paper (OCR)</a>
          <a href="/admin/import">Import questions (CSV / JSON)</a>
          <a href="/admin/import-learning-content">Import learning content (JSON)</a>
          <a href="/admin/content-preview">Preview as student</a>
          <a href="/admin/create-organization">Create organization</a>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', margin: '16px 0' }}>
        {[
          { label: 'Organizations', value: String(data.orgs.length), description: `${institutes} institutes · ${independents} independent teachers` },
          { label: 'Active students', value: String(data.studentTotal), description: 'Students with status “active”' },
          { label: 'Weekly active students', value: String(weeklyActive), description: 'Students with at least one attempt in the last 7 days' },
          { label: 'Attempts (30 days)', value: String(totalAttempts), description: `Peak ${maxDay} in a day` },
          { label: 'Grants expiring in 30 days', value: String(expiring.length), description: 'Active grants ending within 30 days' },
        ].map((stat) => (
          <div key={stat.label} style={card}>
            <div style={{ fontSize: 13, fontWeight: 600 }}>{stat.label}</div>
            <div style={{ fontSize: 28, fontWeight: 700, fontVariantNumeric: 'tabular-nums', lineHeight: 1.2 }}>{stat.value}</div>
            <div style={{ opacity: 0.75, fontSize: 12 }}>{stat.description}</div>
          </div>
        ))}
      </div>

      <h2 style={{ marginTop: 24 }}>Attempts per day (last 30 days)</h2>
      {totalAttempts === 0 ? (
        <p>No attempts in the last 30 days.</p>
      ) : (
        <div role="img" aria-label={`Attempts per day, last 30 days. ${totalAttempts} attempts in total, peak ${maxDay} in a day.`}>
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={perDay} margin={{ top: 8, right: 16, bottom: 8, left: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#9ca3af" strokeOpacity={0.4} />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#6b7280' }} interval={4} />
              <YAxis tick={{ fontSize: 12, fill: '#6b7280' }} allowDecimals={false} width={40} />
              <Tooltip formatter={(value) => [`${value} attempt${value === 1 ? '' : 's'}`, 'Attempts']} labelFormatter={(label) => label} />
              <Bar dataKey="count" name="Attempts" fill="#4f46e5" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}

      <h2 style={{ marginTop: 24 }}>Seats used vs limit, by organization</h2>
      <p style={{ opacity: 0.75, fontSize: 13 }}>
        The limit shown is the smallest active grant seat limit for the organization — the limit seat
        enforcement applies. Organizations with no active grant show no limit.
      </p>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 8 }}>
          <thead>
            <tr>
              <th style={{ textAlign: 'left', borderBottom: '1px solid var(--theme-border-color)', padding: '8px 8px 8px 0' }}>Organization</th>
              <th style={{ textAlign: 'left', borderBottom: '1px solid var(--theme-border-color)', padding: 8 }}>Active students</th>
              <th style={{ textAlign: 'left', borderBottom: '1px solid var(--theme-border-color)', padding: 8 }}>Seat limit</th>
              <th style={{ textAlign: 'left', borderBottom: '1px solid var(--theme-border-color)', padding: 8 }}>Used</th>
            </tr>
          </thead>
          <tbody>
            {data.orgs.map((org) => {
              const activeLimits = data.grants
                .filter((g) => String(typeof g.organization === 'object' ? g.organization.id : g.organization) === String(org.id) && g.isActive)
                .map((g) => g.seatLimit)
              const limit = activeLimits.length > 0 ? Math.min(...activeLimits) : null
              const used = data.studentsByOrg[org.id] ?? 0
              const pct = limit !== null && limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0
              return (
                <tr key={org.id}>
                  <td style={{ padding: '8px 8px 8px 0' }}>{org.name} ({org.status})</td>
                  <td style={{ padding: 8, fontVariantNumeric: 'tabular-nums' }}>{used}</td>
                  <td style={{ padding: 8, fontVariantNumeric: 'tabular-nums' }}>{limit ?? '—'}</td>
                  <td style={{ padding: 8 }}>
                    {limit === null ? (
                      <span>—</span>
                    ) : (
                      <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span style={{ display: 'inline-block', height: 12, width: 120, background: 'var(--theme-elevation-300)', borderRadius: 3, overflow: 'hidden' }}>
                          <span style={{ display: 'block', height: '100%', width: `${pct}%`, background: '#4f46e5' }} />
                        </span>
                        <span style={{ fontVariantNumeric: 'tabular-nums' }}>{pct}%</span>
                      </span>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <h2 style={{ marginTop: 24 }}>Grants expiring in the next 30 days</h2>
      {expiring.length === 0 ? (
        <p>No grants expire in the next 30 days.</p>
      ) : (
        <ul>
          {expiring.map((g) => (
            <li key={g.id}>
              {orgName(g.organization)} — {subjectName(g.subject)} — ends{' '}
              {formatDate(g.endDate)} ({g.seatLimit} seats)
            </li>
          ))}
        </ul>
      )}

      <h2 style={{ marginTop: 24 }}>Recent signups</h2>
      {data.signups.length === 0 ? (
        <p>No accounts yet.</p>
      ) : (
        <ul>
          {data.signups.map((u) => (
            <li key={u.id}>
              {u.name} ({u.email}) — {u.role}, {u.status}
              {typeof u.organization === 'object' && u.organization ? ` · ${u.organization.name}` : ''} · joined{' '}
              {formatDate(u.createdAt)}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
