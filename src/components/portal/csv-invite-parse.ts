/**
 * Pure CSV parsing + per-row validation for the student invite
 * wizard. Kept dependency-free (no Zod, no DOM) so it is unit-testable
 * in isolation; the server route re-validates every row with
 * `parseCsvInvites` before creating invites, so the preview here must
 * mirror the server contract: columns name,email,class, one student
 * per line, class matched case-insensitively against the
 * organization's classes.
 *
 * This parser is deliberately stricter than the server's simple
 * split-on-comma parser: quoted fields may contain commas, line
 * numbers are the physical file lines (the header, when present,
 * counts), and duplicate emails inside the file are flagged here
 * rather than creating two invites for the same student.
 */

export interface CsvInvitePreviewRow {
  /** Physical 1-based line number in the uploaded text. */
  line: number
  name: string
  email: string
  className: string
  valid: boolean
  errors: string[]
}

export interface CsvInviteParseResult {
  rows: CsvInvitePreviewRow[]
  /** File-level errors (no header, no data rows, unreadable shape). */
  errors: { line: number; message: string }[]
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** Split one CSV record into fields, honouring "quoted, fields" and "" escapes. */
export function splitCsvLine(line: string): string[] {
  const fields: string[] = []
  let current = ''
  let inQuotes = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          current += '"'
          i++
        } else {
          inQuotes = false
        }
      } else {
        current += ch
      }
    } else if (ch === '"') {
      inQuotes = true
    } else if (ch === ',') {
      fields.push(current)
      current = ''
    } else {
      current += ch
    }
  }
  fields.push(current)
  return fields.map((f) => f.trim())
}

function isHeaderRow(fields: string[]): boolean {
  const lowered = fields.map((f) => f.toLowerCase())
  return (
    lowered.length === 3 &&
    lowered.includes('name') &&
    lowered.includes('email') &&
    lowered.includes('class')
  )
}

/**
 * Parse CSV text into preview rows. `classNames` are the organization's
 * class names; a row whose class does not match one (case-insensitive)
 * is invalid, matching the server route, which rejects unknown classes
 * per row instead of creating the invite.
 */
export function parseInviteCsv(text: string, classNames: string[]): CsvInviteParseResult {
  const clean = text.replace(/^\uFEFF/, '')
  const physicalLines = clean.split(/\r?\n/)
  const rows: CsvInvitePreviewRow[] = []
  const errors: { line: number; message: string }[] = []
  const knownClasses = new Map(classNames.map((c) => [c.toLowerCase(), c]))
  const seenEmails = new Set<string>()
  let columnOrder: ['name' | 'email' | 'class', 'name' | 'email' | 'class', 'name' | 'email' | 'class'] = ['name', 'email', 'class']
  let sawDataRow = false

  physicalLines.forEach((rawLine, index) => {
    const lineNo = index + 1
    if (rawLine.trim() === '') return
    const fields = splitCsvLine(rawLine)
    if (!sawDataRow && isHeaderRow(fields)) {
      columnOrder = fields.map((f) => f.toLowerCase()) as typeof columnOrder
      return
    }
    sawDataRow = true
    if (fields.length !== 3) {
      rows.push({
        line: lineNo,
        name: fields[0] ?? '',
        email: fields[1] ?? '',
        className: fields[2] ?? '',
        valid: false,
        errors: [`Expected 3 columns (name, email, class); found ${fields.length}.`],
      })
      return
    }
    const byColumn: Record<string, string> = {}
    columnOrder.forEach((col, i) => {
      byColumn[col] = fields[i]
    })
    const name = byColumn.name ?? ''
    const email = byColumn.email ?? ''
    const className = byColumn.class ?? ''
    const rowErrors: string[] = []
    if (name.length === 0) rowErrors.push('Name is required.')
    if (name.length > 100) rowErrors.push('Name must be 100 characters or fewer.')
    if (!EMAIL_RE.test(email)) rowErrors.push('Enter a valid email address.')
    if (className.length === 0) rowErrors.push('Class is required.')
    else if (!knownClasses.has(className.toLowerCase())) {
      rowErrors.push(`No class named "${className}".`)
    }
    const emailKey = email.toLowerCase()
    if (emailKey && seenEmails.has(emailKey)) rowErrors.push('Duplicate email in this file.')
    if (emailKey) seenEmails.add(emailKey)
    rows.push({
      line: lineNo,
      name,
      email,
      // Normalise to the class's stored spelling so the server's
      // case-insensitive match and the preview agree.
      className: knownClasses.get(className.toLowerCase()) ?? className,
      valid: rowErrors.length === 0,
      errors: rowErrors,
    })
  })

  if (rows.length === 0) {
    errors.push({ line: 0, message: 'No student rows found. Add at least one row under the name,email,class header.' })
  }
  return { rows, errors }
}

/** Rebuild the CSV the server route expects, from valid preview rows only. */
export function buildInviteCsv(rows: CsvInvitePreviewRow[]): string {
  const quote = (value: string): string =>
    /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value
  const lines = ['name,email,class']
  for (const row of rows) {
    lines.push([row.name, row.email, row.className].map(quote).join(','))
  }
  return `${lines.join('\n')}\n`
}

/**
 * Downloadable template: header plus two example rows (clearly
 * example addresses) using the organization's first class, so the
 * examples validate in the preview and show the expected shape.
 * The wizard's preview step shows every row before anything is
 * sent, so an unchanged template cannot silently invite examples.
 */
export function inviteCsvTemplate(firstClassName?: string): string {
  const klass = firstClassName ?? 'Example Class'
  return (
    'name,email,class\n' +
    `Amina Example,amina@example.com,${klass}\n` +
    `Bilal Example,bilal@example.com,${klass}\n`
  )
}
