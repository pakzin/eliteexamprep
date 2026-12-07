'use client'

import React from 'react'
import { formatDate } from '@/lib/format-date'

interface OrgDoc { id: string; name: string; type: string; status: string }
interface GrantDoc { id: string; organization: string | OrgDoc; subject: string | { name?: string }; seatLimit: number; endDate: string; isActive: boolean }

async function fetchCollection(slug: string): Promise<{ docs: any[]; totalDocs: number }> {
  const sep = slug.includes('?') ? '&' : '?'
  const res = await fetch(`/api/${slug}${sep}limit=100&depth=0`, { credentials: 'include' })
  if (!res.ok) throw new Error(`Could not load ${slug} (${res.status}). Sign in as a super admin.`)
  return res.json()
}

/** Super-admin overview dashboard (Portal 1), at /admin/overview. */
interface AttemptDoc {
  user: string | { id?: string }
  attemptedAt: string
}

export default function OverviewView() {
  const [data, setData] = React.useState<{
    orgs: OrgDoc[]
    studentTotal: number
    studentsByOrg: Record<string, number>
    grants: GrantDoc[]
    attempts: AttemptDoc[]
  } | null>(null)
  const [error, setError] = React.useState<string | null>(null)

  React.useEffect(() => {
    ;(async () => {
      try {
        const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString()
        const [orgs, students, grants, attempts] = await Promise.all([
          fetchCollection('organizations'),
          fetchCollection('users?where[role][equals]=student&where[status][equals]=active'),
          fetchCollection('examAccess'),
          fetchCollection(
            `attempts?where[attemptedAt][greater_than_equal]=${encodeURIComponent(thirtyDaysAgo)}&limit=2000`,
          ),
        ])
        const byOrg: Record<string, number> = {}
        for (const s of students.docs as any[]) {
          const orgId = typeof s.organization === 'object' ? s.organization?.id : s.organization
          if (orgId) byOrg[String(orgId)] = (byOrg[String(orgId)] ?? 0) + 1
        }
        setData({
          orgs: orgs.docs as OrgDoc[],
          studentTotal: students.totalDocs,
          studentsByOrg: byOrg,
          grants: grants.docs as GrantDoc[],
          attempts: attempts.docs as AttemptDoc[],
        })
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not load the overview.')
      }
    })()
  }, [])

  if (error) return <div style={{ padding: 24 }}><h1>Overview</h1><p>{error}</p></div>
  if (!data) return <div style={{ padding: 24 }}><h1>Overview</h1><p>Loading…</p></div>

  const institutes = data.orgs.filter((o) => o.type === 'institute').length
  const independents = data.orgs.filter((o) => o.type === 'independentTeacher').length
  const totalSeats = data.grants.filter((g) => g.isActive).reduce((n, g) => n + g.seatLimit, 0)
  const now = Date.now()
  const expiring = data.grants.filter((g) => {
    const end = new Date(g.endDate).getTime()
    return g.isActive && end >= now && end <= now + 30 * 24 * 60 * 60 * 1000
  })

  // Charts from the last 30 days of attempts (values printed next to
  // every bar, so colour is never the only signal).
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
  const maxDay = Math.max(1, ...perDay.map((d) => d.count))

  return (
    <div style={{ padding: 24, maxWidth: 960 }}>
      <h1>Overview</h1>
      <p>Organizations, students, seats and expiring grants across the platform.</p>
      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', margin: '16px 0' }}>
        {[
          ['Organizations', String(data.orgs.length)],
          ['Institutes', String(institutes)],
          ['Independent teachers', String(independents)],
          ['Active students', String(data.studentTotal)],
          ['Seats (active grants)', `${data.studentTotal} / ${totalSeats}`],
          ['Grants expiring in 30 days', String(expiring.length)],
        ].map(([label, value]) => (
          <div key={label} style={{ border: '1px solid #e5e7eb', borderRadius: 8, padding: 16, minWidth: 160 }}>
            <div style={{ fontSize: 24, fontWeight: 700 }}>{value}</div>
            <div style={{ color: '#6b7280' }}>{label}</div>
          </div>
        ))}
      </div>
      <h2 style={{ marginTop: 24 }}>Weekly active students: {weeklyActive}</h2>
      <p>Students with at least one attempt in the last 7 days.</p>

      <h2 style={{ marginTop: 24 }}>Attempts per day (last 30 days)</h2>
      <div role="img" aria-label={`Attempts per day, last 30 days. Peak ${maxDay} attempts in a day.`}>
        {perDay.map((d) => (
          <div key={d.label} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
            <span style={{ width: 110, fontSize: 12, color: '#6b7280' }}>{d.label}</span>
            <div style={{ height: 14, width: `${Math.round((d.count / maxDay) * 320)}px`, maxWidth: 320, background: '#4f46e5', borderRadius: 3 }} />
            <span style={{ fontSize: 12 }}>{d.count}</span>
          </div>
        ))}
      </div>

      <h2 style={{ marginTop: 24 }}>Seats used vs limit, by organization</h2>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead><tr><th style={{ textAlign: 'left' }}>Organization</th><th style={{ textAlign: 'left' }}>Students</th><th style={{ textAlign: 'left' }}>Seat limit</th><th style={{ textAlign: 'left' }}>Used</th></tr></thead>
        <tbody>
          {data.orgs.map((org) => {
            const limit = data.grants.filter((g) => String(typeof g.organization === 'object' ? g.organization.id : g.organization) === String(org.id) && g.isActive).reduce((n, g) => n + g.seatLimit, 0)
            const used = data.studentsByOrg[org.id] ?? 0
            const pct = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0
            return (
              <tr key={org.id}>
                <td>{org.name} ({org.status})</td>
                <td>{used}</td>
                <td>{limit}</td>
                <td>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <div style={{ height: 14, width: 120, background: '#e5e7eb', borderRadius: 3, overflow: 'hidden' }}>
                      <div style={{ height: '100%', width: `${pct}%`, background: '#4f46e5' }} />
                    </div>
                    <span>{pct}%</span>
                  </div>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <h2 style={{ marginTop: 24 }}>Grants expiring in the next 30 days</h2>
      {expiring.length === 0 ? (
        <p>No grants expire in the next 30 days.</p>
      ) : (
        <ul>
          {expiring.map((g) => (
            <li key={g.id}>
              {typeof g.subject === 'object' ? g.subject?.name : g.subject} — ends {formatDate(g.endDate)} ({g.seatLimit} seats)
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
