/**
 * Weekly digest content — pure and unit-tested. The cron route
 * gathers the numbers; this module turns them into the email.
 */

export interface DigestAtRiskStudent {
  name: string
  flags: string[]
}

export interface DigestOverdue {
  assignmentTitle: string
  studentName: string
  dueDate: string
}

export interface DigestClassInput {
  className: string
  attempts: number
  activeStudents: number
  totalStudents: number
  atRisk: DigestAtRiskStudent[]
  overdue: DigestOverdue[]
}

export function buildWeeklyDigest(opts: {
  orgName: string
  weekLabel: string
  classes: DigestClassInput[]
}): { subject: string; text: string; html: string } {
  const subject = `Weekly digest: ${opts.orgName} — ${opts.weekLabel}`
  const lines: string[] = [
    `Weekly digest for ${opts.orgName} (${opts.weekLabel}).`,
    '',
  ]
  const htmlParts: string[] = [`<h1>Weekly digest — ${opts.orgName}</h1>`, `<p>${opts.weekLabel}</p>`]
  if (opts.classes.length === 0) {
    lines.push('No classes with activity this week.')
    htmlParts.push('<p>No classes with activity this week.</p>')
  }
  for (const c of opts.classes) {
    lines.push(
      `${c.className}: ${c.attempts} attempts, ${c.activeStudents} of ${c.totalStudents} students active.`,
    )
    htmlParts.push(
      `<h2>${c.className}</h2><p>${c.attempts} attempts, ${c.activeStudents} of ${c.totalStudents} students active.</p>`,
    )
    if (c.atRisk.length > 0) {
      lines.push(`  At-risk students: ${c.atRisk.map((s) => `${s.name} (${s.flags.join('; ')})`).join(', ')}.`)
      htmlParts.push(
        `<p>At-risk students: ${c.atRisk.map((s) => `<strong>${s.name}</strong> (${s.flags.join('; ')})`).join(', ')}.</p>`,
      )
    }
    if (c.overdue.length > 0) {
      lines.push(
        `  Overdue assignments: ${c.overdue.map((o) => `${o.assignmentTitle} — ${o.studentName}, due ${o.dueDate}`).join('; ')}.`,
      )
      htmlParts.push(
        `<p>Overdue assignments: ${c.overdue.map((o) => `${o.assignmentTitle} — ${o.studentName}, due ${o.dueDate}`).join('; ')}.</p>`,
      )
    }
  }
  return { subject, text: lines.join('\n'), html: htmlParts.join('\n') }
}
