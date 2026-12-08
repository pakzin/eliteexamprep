import { describe, expect, it } from 'vitest'
import {
  buildInviteCsv,
  inviteCsvTemplate,
  parseInviteCsv,
  splitCsvLine,
} from '../src/components/portal/csv-invite-parse'

const CLASSES = ['Year 11 Maths', 'A-Level Maths Group']

describe('splitCsvLine', () => {
  it('honours quoted commas and escaped quotes', () => {
    expect(splitCsvLine('"Doe, Jane",jane@example.com,"Year 11 Maths"')).toEqual([
      'Doe, Jane',
      'jane@example.com',
      'Year 11 Maths',
    ])
    expect(splitCsvLine('"Say ""hi""",a@example.com,Class')).toEqual(['Say "hi"', 'a@example.com', 'Class'])
  })

  it('trims surrounding whitespace', () => {
    expect(splitCsvLine('  Sara  , sara@example.com , Year 11 Maths ')).toEqual([
      'Sara',
      'sara@example.com',
      'Year 11 Maths',
    ])
  })
})

describe('parseInviteCsv', () => {
  it('parses the template, tolerating the header row', () => {
    const { rows, errors } = parseInviteCsv(inviteCsvTemplate('Year 11 Maths'), CLASSES)
    expect(errors).toEqual([])
    expect(rows).toHaveLength(2)
    expect(rows.every((r) => r.valid)).toBe(true)
    expect(rows[0]).toMatchObject({ name: 'Amina Example', email: 'amina@example.com', className: 'Year 11 Maths' })
  })

  it('accepts rows without a header and counts physical line numbers', () => {
    const { rows } = parseInviteCsv('Sara,sara@example.com,Year 11 Maths\nbad-row\n', CLASSES)
    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatchObject({ line: 1, valid: true })
    expect(rows[1]).toMatchObject({ line: 2, valid: false })
    expect(rows[1].errors[0]).toContain('Expected 3 columns')
  })

  it('flags an unknown class, a bad email and a missing name per row', () => {
    const csv = [
      'name,email,class',
      ',no-name@example.com,Year 11 Maths',
      'No Email,not-an-email,Year 11 Maths',
      'No Class,ok@example.com,No Such Class',
    ].join('\n')
    const { rows } = parseInviteCsv(csv, CLASSES)
    expect(rows).toHaveLength(3)
    expect(rows.map((r) => r.line)).toEqual([2, 3, 4])
    expect(rows[0].errors).toContain('Name is required.')
    expect(rows[1].errors).toContain('Enter a valid email address.')
    expect(rows[2].errors).toContain('No class named "No Such Class".')
    expect(rows.every((r) => !r.valid)).toBe(true)
  })

  it('matches class names case-insensitively and normalises the spelling', () => {
    const { rows } = parseInviteCsv('Sara,sara@example.com,year 11 maths', CLASSES)
    expect(rows[0].valid).toBe(true)
    expect(rows[0].className).toBe('Year 11 Maths')
  })

  it('flags duplicate emails (case-insensitive) on later rows only', () => {
    const csv = 'Sara,sara@example.com,Year 11 Maths\nSara Again,SARA@example.com,Year 11 Maths'
    const { rows } = parseInviteCsv(csv, CLASSES)
    expect(rows[0].valid).toBe(true)
    expect(rows[1].valid).toBe(false)
    expect(rows[1].errors).toContain('Duplicate email in this file.')
  })

  it('skips blank lines without shifting line numbers', () => {
    const { rows } = parseInviteCsv('\n\nSara,sara@example.com,Year 11 Maths\n\n', CLASSES)
    expect(rows).toHaveLength(1)
    expect(rows[0].line).toBe(3)
  })

  it('reports an empty file as a file-level error', () => {
    const { rows, errors } = parseInviteCsv('name,email,class\n', CLASSES)
    expect(rows).toHaveLength(0)
    expect(errors).toHaveLength(1)
    expect(errors[0].message).toContain('No student rows found')
  })

  it('handles CRLF and a BOM', () => {
    const { rows } = parseInviteCsv('\uFEFFname,email,class\r\nSara,sara@example.com,Year 11 Maths\r\n', CLASSES)
    expect(rows).toHaveLength(1)
    expect(rows[0].valid).toBe(true)
  })

  it('accepts a reordered header (email,name,class)', () => {
    const { rows } = parseInviteCsv('email,name,class\nsara@example.com,Sara,Year 11 Maths', CLASSES)
    expect(rows[0]).toMatchObject({ name: 'Sara', email: 'sara@example.com', valid: true })
  })
})

describe('buildInviteCsv', () => {
  it('rebuilds only the rows given, quoting fields with commas', () => {
    const { rows } = parseInviteCsv('"Doe, Jane",jane@example.com,Year 11 Maths', CLASSES)
    expect(buildInviteCsv(rows)).toBe('name,email,class\n"Doe, Jane",jane@example.com,Year 11 Maths\n')
  })

  it('round-trips through the server-shaped contract', () => {
    const csv = buildInviteCsv(parseInviteCsv(inviteCsvTemplate('Year 11 Maths'), CLASSES).rows)
    const again = parseInviteCsv(csv, CLASSES)
    expect(again.rows).toHaveLength(2)
    expect(again.rows.every((r) => r.valid)).toBe(true)
  })
})
