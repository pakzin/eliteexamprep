import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  browseRowLabel,
  groupPastPapers,
  levelForCode,
  mapScrapedPaper,
  pairKeyFor,
  paperKeyFor,
  parsePaperVariant,
  projectPastPaperForReader,
  resolvePastPaperSubject,
  sessionLabel,
  slugForFilename,
  titleForPastPaper,
  type PastPaperBrowseRow,
} from '../src/lib/past-papers'
import { mapSubjectFiles, parseSubjectFile } from '../src/lib/past-paper-import'
import {
  canReadPastPaper,
  canStudentReadPastPaper,
  type Actor,
  type ExamAccessLike,
  type OrganizationLike,
} from '../src/lib/access-rules'

const liveSubjects = new Map([['a-level-mathematics', 'subj-alevel']])
const grant: ExamAccessLike = {
  organizationId: 'org-1',
  subjectId: 'subj-alevel',
  seatLimit: 10,
  startDate: '2025-01-01',
  endDate: '2027-01-01',
  isActive: true,
}
const org: OrganizationLike = { id: 'org-1', type: 'institute', status: 'active' }
const student: Actor = { id: 'stu-1', role: 'student', organizationId: 'org-1' }
const teacher: Actor = { id: 'tea-1', role: 'teacher', organizationId: 'org-1' }
const orgAdmin: Actor = { id: 'adm-1', role: 'orgAdmin', organizationId: 'org-1' }
const superAdmin: Actor = { id: 'sup-1', role: 'superAdmin', organizationId: null }
const now = new Date('2026-06-01')

describe('level derivation from syllabus code', () => {
  it('97xx codes are A Level even when the JSON level says O Level', () => {
    expect(levelForCode('9709')).toBe('a-level')
    expect(levelForCode('9700')).toBe('a-level')
    expect(levelForCode('4024')).toBe('o-level')
    expect(levelForCode('5054')).toBe('o-level')
  })
})

describe('subject resolution (maths only, never auto-create)', () => {
  it('9709 resolves to the live A-Level Mathematics subject', () => {
    const r = resolvePastPaperSubject('9709', liveSubjects)
    expect(r).toEqual({ subjectId: 'subj-alevel', skipReason: null, level: 'a-level' })
  })

  it('4024 and 4037 are maths but have no live subject, so they skip', () => {
    for (const code of ['4024', '4037']) {
      const r = resolvePastPaperSubject(code, liveSubjects)
      expect(r.subjectId).toBeNull()
      expect(r.skipReason).toMatch(/no matching subject/)
    }
  })

  it('non-maths codes skip, and 9709 skips when the subject is not seeded', () => {
    expect(resolvePastPaperSubject('9700', liveSubjects).subjectId).toBeNull()
    expect(resolvePastPaperSubject('5054', liveSubjects).subjectId).toBeNull()
    expect(resolvePastPaperSubject('9709', new Map()).skipReason).toMatch(/not in the seeded curriculum/)
  })
})

describe('2059/3247 filename fix', () => {
  it('parses the paper number from the filename and drops the variant', () => {
    expect(parsePaperVariant('2059', '2059_s26_qp_01.pdf', 0, null)).toEqual({ paperNumber: 1, variant: null })
    expect(parsePaperVariant('3247', '3247_s26_ms_1.pdf', 0, null)).toEqual({ paperNumber: 1, variant: null })
    expect(parsePaperVariant('3247', '3247_s26_qp_02.pdf', 0, null)).toEqual({ paperNumber: 2, variant: null })
  })

  it('does not apply the fix to other codes', () => {
    expect(parsePaperVariant('9709', '9709_s26_qp_11.pdf', 1, 1)).toEqual({ paperNumber: 1, variant: 1 })
    expect(parsePaperVariant('5054', '5054_s26_qp_32.pdf', 3, 2)).toEqual({ paperNumber: 3, variant: 2 })
  })
})

describe('scraped row mapping', () => {
  const row = {
    filename: '9709_s26_qp_11.pdf',
    year: '2026',
    session: 'may-june',
    type: 'qp',
    paper: '1',
    variant: '1',
    pages: '20',
    chars: '91711',
    low_text: 'False',
    source_url: 'https://pastpapers.papacambridge.com/directories/CAIE/CAIE-pastpapers/upload/9709_s26_qp_11.pdf',
    text: '1. Find x. [2]',
  }

  it('maps stringly-typed rows, derives paperKey/slug/title, stays draft', () => {
    const { paper, skipped } = mapScrapedPaper(row, { code: '9709', subjectId: 'subj-alevel', subjectName: 'Mathematics' })
    expect(skipped).toBeUndefined()
    expect(paper?.paperKey).toBe('9709-2026-may-june-qp-1-1')
    expect(paper?.slug).toBe('9709-s26-qp-11')
    expect(paper?.title).toBe('Mathematics — May/June 2026 — Paper 1 Variant 1 (Question Paper)')
    expect(paper?.status).toBe('draft')
    expect(paper?.isActive).toBe(true)
    expect(paper?.charCount).toBe(91711)
    expect(paper?.lowText).toBe(false)
    expect(paper?.pairKey).toBe('9709-2026-may-june-1-1')
    expect(pairKeyFor('9709', 2026, 'may-june', 1, 1)).toBe('9709-2026-may-june-1-1')
    expect(paperKeyFor('9709', 2026, 'may-june', 'ms', 1, 1)).toBe('9709-2026-may-june-ms-1-1')
  })

  it('skips bad session, bad type, paper 0 (non-2059/3247), bad URL and over-long text', () => {
    expect(mapScrapedPaper({ ...row, session: 'summer' }, { code: '9709', subjectId: 's', subjectName: 'M' }).skipped?.reason).toMatch(/session/)
    expect(mapScrapedPaper({ ...row, type: 'xx' }, { code: '9709', subjectId: 's', subjectName: 'M' }).skipped?.reason).toMatch(/type/)
    expect(mapScrapedPaper({ ...row, paper: 0 }, { code: '9709', subjectId: 's', subjectName: 'M' }).skipped?.reason).toMatch(/paper number/)
    expect(mapScrapedPaper({ ...row, source_url: 'ftp://x/y.pdf' }, { code: '9709', subjectId: 's', subjectName: 'M' }).skipped?.reason).toMatch(/sourceUrl/)
    expect(
      mapScrapedPaper({ ...row, text: 'x'.repeat(200001) }, { code: '9709', subjectId: 's', subjectName: 'M' }).skipped?.reason,
    ).toMatch(/over the/)
  })

  it('accepts feb-march and a missing variant', () => {
    const { paper } = mapScrapedPaper(
      { ...row, session: 'feb-march', variant: null },
      { code: '9709', subjectId: 's', subjectName: 'M' },
    )
    expect(paper?.session).toBe('feb-march')
    expect(paper?.variant).toBeNull()
    expect(paper?.paperKey).toBe('9709-2026-feb-march-qp-1-none')
  })
})

describe('committed fixture maps end to end', () => {
  it('9709 fixture: 3 rows map, QP/MS share a pairKey, duplicate paperKey dedupes', () => {
    const raw = JSON.parse(readFileSync(join(process.cwd(), 'tests/fixtures/past-papers-9709.json'), 'utf8'))
    const { file, error } = parseSubjectFile(raw)
    expect(error).toBeNull()
    // The fixture deliberately carries the partner's wrong level.
    expect(raw.level).toBe('O Level')
    const { mapped, skipped } = mapSubjectFiles([file!], liveSubjects)
    expect(skipped).toEqual([])
    expect(mapped).toHaveLength(3)
    const qp = mapped.find((m) => m.type === 'qp' && m.session === 'may-june')!
    const ms = mapped.find((m) => m.type === 'ms')!
    expect(qp.pairKey).toBe(ms.pairKey)

    // A second copy of the same file dedupes on paperKey within the run.
    const again = mapSubjectFiles([file!, file!], liveSubjects)
    expect(again.mapped).toHaveLength(3)
    expect(again.skipped).toHaveLength(3)
    expect(again.skipped[0].reason).toMatch(/Duplicate paperKey/)
  })

  it('a non-maths file skips every row with a reason', () => {
    const { file } = parseSubjectFile({ code: '9700', name: 'Biology', papers: [{ filename: '9700_s26_qp_11.pdf', year: 2026, session: 'may-june', type: 'qp', paper: 1, variant: 1, source_url: 'https://example.invalid/x.pdf', text: 'x' }] })
    const { mapped, skipped } = mapSubjectFiles([file!], liveSubjects)
    expect(mapped).toEqual([])
    expect(skipped).toHaveLength(1)
    expect(skipped[0].reason).toMatch(/Non-maths/)
  })
})

describe('browse grouping', () => {
  const row = (over: Partial<PastPaperBrowseRow>): PastPaperBrowseRow => ({
    id: '1',
    title: 't',
    year: 2026,
    session: 'may-june',
    type: 'qp',
    paperNumber: 1,
    variant: 1,
    filename: 'f.pdf',
    sourceUrl: 'https://example.invalid/f.pdf',
    pages: 10,
    pairedPaperId: null,
    pairedSourceUrl: null,
    ...over,
  })

  it('groups year desc, session in order, qp before ms, labels read correctly', () => {
    const groups = groupPastPapers([
      row({ id: 'a', year: 2025, session: 'oct-nov', type: 'ms', paperNumber: 1, variant: 1 }),
      row({ id: 'b', year: 2026, session: 'feb-march', type: 'qp', paperNumber: 1, variant: 1 }),
      row({ id: 'c', year: 2026, session: 'may-june', type: 'ms', paperNumber: 1, variant: 1 }),
      row({ id: 'd', year: 2026, session: 'may-june', type: 'qp', paperNumber: 1, variant: 1 }),
      row({ id: 'e', year: 2026, session: 'may-june', type: 'qp', paperNumber: 2, variant: 1 }),
    ])
    expect(groups.map((g) => g.year)).toEqual([2026, 2025])
    expect(groups[0].sessions.map((s) => s.session)).toEqual(['may-june', 'feb-march'])
    expect(groups[0].sessions[0].sessionLabel).toBe('May/June')
    expect(groups[0].sessions[0].papers.map((p) => p.id)).toEqual(['d', 'c', 'e'])
    expect(sessionLabel('feb-march')).toBe('Feb/March')
    expect(browseRowLabel(row({ paperNumber: 2, variant: 3, type: 'ms' }))).toBe('Paper 2 · Variant 3 — Mark scheme')
    expect(browseRowLabel(row({ paperNumber: 1, variant: null, type: 'qp' }))).toBe('Paper 1 — Question paper')
    expect(slugForFilename('9709_s26_qp_11.pdf')).toBe('9709-s26-qp-11')
    expect(
      titleForPastPaper({ subjectName: 'Mathematics', year: 2025, session: 'oct-nov', paperNumber: 1, variant: null, type: 'ms' }),
    ).toBe('Mathematics — Oct/Nov 2025 — Paper 1 (Mark Scheme)')
  })
})

describe('past-paper access rules', () => {
  const published = { id: 'p1', subjectId: 'subj-alevel', status: 'published' as const, isActive: true }
  const draft = { ...published, status: 'draft' as const }

  it('students read published grant-covered rows only', () => {
    expect(canStudentReadPastPaper(student, published, [grant], org, now)).toBe(true)
    expect(canStudentReadPastPaper(student, draft, [grant], org, now)).toBe(false)
    expect(canStudentReadPastPaper(student, published, [], org, now)).toBe(false)
    expect(canStudentReadPastPaper(student, published, [{ ...grant, organizationId: 'org-2' }], org, now)).toBe(false)
    expect(canStudentReadPastPaper(student, published, [{ ...grant, isActive: false }], org, now)).toBe(false)
    expect(canStudentReadPastPaper(student, published, [grant], { ...org, status: 'suspended' }, now)).toBe(false)
    expect(canStudentReadPastPaper(student, { ...published, isActive: false }, [grant], org, now)).toBe(false)
    expect(canStudentReadPastPaper(teacher, published, [grant], org, now)).toBe(false)
  })

  it('staff read drafts too, within their own org grants; superAdmin reads all', () => {
    expect(canReadPastPaper(teacher, draft, [grant], org, now)).toBe(true)
    expect(canReadPastPaper(orgAdmin, draft, [grant], org, now)).toBe(true)
    expect(canReadPastPaper(teacher, draft, [], org, now)).toBe(false)
    expect(canReadPastPaper({ ...teacher, organizationId: 'org-2' }, draft, [grant], org, now)).toBe(false)
    expect(canReadPastPaper(superAdmin, draft, [], null, now)).toBe(true)
    expect(canReadPastPaper(superAdmin, { ...draft, isActive: false }, [], null, now)).toBe(true)
  })

  it('extractedText is stripped for everyone except superAdmin', () => {
    const doc = { id: 'p1', title: 't', extractedText: 'secret dump' }
    expect(projectPastPaperForReader(doc, 'student')).not.toHaveProperty('extractedText')
    expect(projectPastPaperForReader(doc, 'teacher')).not.toHaveProperty('extractedText')
    expect(projectPastPaperForReader(doc, 'orgAdmin')).not.toHaveProperty('extractedText')
    expect(projectPastPaperForReader(doc, null)).not.toHaveProperty('extractedText')
    expect(projectPastPaperForReader(doc, 'superAdmin')).toHaveProperty('extractedText', 'secret dump')
  })
})
