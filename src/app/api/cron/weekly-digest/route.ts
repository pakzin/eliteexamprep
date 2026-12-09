import { NextResponse, type NextRequest } from 'next/server'
import { buildWeeklyDigest } from '@/lib/digest'
import { runOrgDigests } from '@/lib/digest-run'
import { sendEmail } from '@/lib/email'
import { formatDate } from '@/lib/format-date'
import { getPayloadClient } from '@/lib/payload'
import { loadPortalReport } from '@/lib/portal-report'
import { secretsEqual } from '@/lib/secret-compare'
import { idOf } from '@/lib/access-rules'

/**
 * Weekly digest — Monday 08:00 Asia/Karachi via Vercel Cron
 * (see vercel.json). Protected by the CRON_SECRET bearer token;
 * fails closed when the secret is not configured. Without Brevo
 * credentials sendEmail logs instead of sending, like other emails.
 */
function authorized(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET
  if (!secret) return false
  const header = request.headers.get('authorization')
  if (!header?.startsWith('Bearer ')) return false
  // Timing-safe compare (Sprint 4, S9): no `===` on secrets.
  return secretsEqual(header.slice('Bearer '.length), secret)
}

async function runDigest() {
  const payload = await getPayloadClient()
  const now = new Date()
  const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)
  const weekLabel = `${formatDate(weekAgo)} – ${formatDate(now)}`

  const orgs: any[] = (await payload.find({ collection: 'organizations', limit: 200, depth: 0, overrideAccess: true })).docs

  // Per-org isolation (Phase 5): one failing org must not abort
  // the whole run. Failures are recorded and reported. The loop and
  // counting live in runOrgDigests (src/lib/digest-run.ts) so the
  // failure path is unit-tested; this closure owns only the I/O.
  const processOrg = async (org: any) => {
    const orgId = String(org.id)
    const report = await loadPortalReport(payload, { organizationId: orgId, now })
    const studentIds = report.students.map((s) => s.id)
    const weeklyAttempts: any[] = studentIds.length
      ? (
          await payload.find({
            collection: 'attempts',
            where: { and: [{ user: { in: studentIds } }, { attemptedAt: { greater_than_equal: weekAgo.toISOString() } }] },
            limit: 2000,
            depth: 0,
            overrideAccess: true,
          })
        ).docs
      : []
    const attemptsByStudent = new Map<string, number>()
    for (const a of weeklyAttempts) {
      const uid = idOf(a.user) ?? ''
      attemptsByStudent.set(uid, (attemptsByStudent.get(uid) ?? 0) + 1)
    }
    const classes = report.classes.map((c) => {
      const inClass = report.students.filter((s) => s.classIds.includes(c.id))
      return {
        className: c.name,
        attempts: inClass.reduce((sum, s) => sum + (attemptsByStudent.get(s.id) ?? 0), 0),
        activeStudents: inClass.filter((s) => (attemptsByStudent.get(s.id) ?? 0) > 0).length,
        totalStudents: inClass.length,
        atRisk: inClass
          .filter((s) => s.flags.length > 0)
          .map((s) => ({ name: s.name, flags: s.flags.map((f) => f.detail) })),
        overdue: inClass.flatMap((s) =>
          s.assignments
            .filter((a) => a.status === 'late')
            .map((a) => ({ assignmentTitle: a.title, studentName: s.name, dueDate: formatDate(a.dueAt) })),
        ),
      }
    })
    const digest = buildWeeklyDigest({ orgName: org.name, weekLabel, classes })
    const recipients: any[] = (
      await payload.find({
        collection: 'users',
        where: { and: [{ organization: { equals: orgId } }, { role: { in: ['orgAdmin', 'teacher'] } }, { status: { equals: 'active' } }] },
        limit: 100,
        depth: 0,
        overrideAccess: true,
      })
    ).docs
    let orgSent = false
    for (const r of recipients) {
      const ok = await sendEmail({ to: r.email, subject: digest.subject, html: digest.html, text: digest.text })
      if (ok) orgSent = true
    }
    return { recipients: recipients.length, sent: orgSent }
  }

  const summary = await runOrgDigests(orgs, processOrg, (org, e) => {
    console.error('[weekly-digest] Failed for org', org.name, e instanceof Error ? e.message : e)
  })
  return { ...summary, weekLabel }
}

export async function GET(request: NextRequest) {
  if (!authorized(request)) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 })
  }
  const result = await runDigest()
  return NextResponse.json({ ok: true, ...result })
}

export async function POST(request: NextRequest) {
  return GET(request)
}
