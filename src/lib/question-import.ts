/**
 * Question importer parsing — pure and unit-tested.
 *
 * JSON imports reuse `mapQuestion` directly (same shape as the seed
 * files). CSV imports use the template columns:
 *   slug,topicSlug,text,answerType,correctAnswer,marks,difficulty,
 *   commandWord,skills,estimatedMinutes,hints,workedSolution,options
 * Lists inside a cell are separated by `;`. Options are `a=label;b=label`.
 * Quoted cells may contain commas; the parser honours CSV quotes.
 */

export const QUESTION_CSV_TEMPLATE =
  'slug,topicSlug,text,answerType,correctAnswer,marks,difficulty,commandWord,skills,estimatedMinutes,hints,workedSolution,options\n' +
  'example-question,algebra,"Solve $x + 2 = 5$.",numeric,3,1,easy,find,,1,"Move 2 to the other side.","$x = 3$.",\n'

const CSV_COLUMNS = [
  'slug',
  'topicSlug',
  'text',
  'answerType',
  'correctAnswer',
  'marks',
  'difficulty',
  'commandWord',
  'skills',
  'estimatedMinutes',
  'hints',
  'workedSolution',
  'options',
] as const

function parseCsvLine(line: string): string[] {
  const cells: string[] = []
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
      cells.push(current.trim())
      current = ''
    } else {
      current += ch
    }
  }
  cells.push(current.trim())
  return cells
}

export function parseCsvQuestions(text: string): {
  rows: Record<string, unknown>[]
  errors: { line: number; message: string }[]
} {
  const rows: Record<string, unknown>[] = []
  const errors: { line: number; message: string }[] = []
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0)
  const dataLines = lines.filter(
    (l, i) => !(i === 0 && /^slug\s*,/i.test(l)),
  )
  dataLines.forEach((line, index) => {
    const cells = parseCsvLine(line)
    if (cells.length < 5) {
      errors.push({ line: index + 1, message: 'Row needs at least slug, topicSlug, text, answerType and correctAnswer.' })
      return
    }
    const row: Record<string, unknown> = {}
    CSV_COLUMNS.forEach((col, i) => {
      row[col] = cells[i] ?? ''
    })
    row.marks = row.marks ? Number(row.marks) : 1
    row.estimatedMinutes = row.estimatedMinutes ? Number(row.estimatedMinutes) : undefined
    row.skills = String(row.skills ?? '')
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean)
    row.hints = String(row.hints ?? '')
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((hint) => ({ hint }))
    row.options = String(row.options ?? '')
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((part) => {
        const eq = part.indexOf('=')
        if (eq === -1) return { optionId: part, label: part }
        return { optionId: part.slice(0, eq).trim(), label: part.slice(eq + 1).trim() }
      })
    rows.push(row)
  })
  return { rows, errors }
}
