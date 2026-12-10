/**
 * Subject cards for the Study library — pure and unit-tested.
 *
 * The library shows one card per granted subject instead of a
 * subject dropdown. A card carries the subject name, its exam
 * label (qualification · board), counts by content kind, and
 * honest progress: lectures/notes marked complete plus quizzes
 * and papers attempted at least once. Nothing here invents
 * progress — a subject with no activity shows "Not started yet".
 */

export type SubjectCardKind = 'lecture' | 'notes' | 'quiz' | 'paper'

export interface SubjectCardSubject {
  id: string
  name: string
  qualificationName?: string | null
  boardName?: string | null
}

export interface SubjectCardResource {
  id: string
  kind: string
  subjectId: string | null
}

export interface SubjectCardSummary {
  subjectId: string
  subjectName: string
  /** e.g. "A-Level · Cambridge", "A-Level", or "" when unknown. */
  examLabel: string
  counts: Record<SubjectCardKind, number>
  total: number
  /** Completed lectures/notes + attempted quizzes/papers. */
  doneCount: number
  /** Rounded percent, or null when the subject has no items. */
  progressPercent: number | null
  /** Deterministic 0..3 motif key for the card illustration. */
  motif: number
}

const CARD_KINDS: SubjectCardKind[] = ['lecture', 'notes', 'quiz', 'paper']

export function examLabelForSubject(subject: SubjectCardSubject): string {
  // Qualification and board names can repeat (e.g. the IB board is
  // itself named "International Baccalaureate"), so collapse consecutive
  // duplicates instead of printing the same name twice.
  const parts = [subject.qualificationName, subject.boardName].filter(Boolean) as string[]
  return parts.filter((part, i) => part !== parts[i - 1]).join(' · ')
}

/** Stable motif pick from a subject id, so a card keeps its look. */
export function subjectMotif(subjectId: string): number {
  let hash = 0
  for (let i = 0; i < subjectId.length; i++) {
    hash = (hash * 31 + subjectId.charCodeAt(i)) >>> 0
  }
  return hash % 4
}

function isCardKind(kind: string): kind is SubjectCardKind {
  return (CARD_KINDS as string[]).includes(kind)
}

export function buildSubjectCards(opts: {
  subjects: SubjectCardSubject[]
  resources: SubjectCardResource[]
  /** Content ids the student marked complete (lectures/notes). */
  completedIds: ReadonlySet<string>
  /** Content ids with at least one attempt (quizzes/papers). */
  attemptedIds: ReadonlySet<string>
}): SubjectCardSummary[] {
  const bySubject = new Map<string, SubjectCardResource[]>()
  for (const r of opts.resources) {
    if (!r.subjectId || !isCardKind(r.kind)) continue
    const list = bySubject.get(r.subjectId) ?? []
    list.push(r)
    bySubject.set(r.subjectId, list)
  }

  return [...opts.subjects]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((subject) => {
      const items = bySubject.get(subject.id) ?? []
      const counts: Record<SubjectCardKind, number> = { lecture: 0, notes: 0, quiz: 0, paper: 0 }
      let doneCount = 0
      for (const item of items) {
        if (!isCardKind(item.kind)) continue
        counts[item.kind] += 1
        const done =
          (item.kind === 'lecture' || item.kind === 'notes'
            ? opts.completedIds.has(item.id)
            : opts.attemptedIds.has(item.id))
        if (done) doneCount += 1
      }
      const total = items.length
      return {
        subjectId: subject.id,
        subjectName: subject.name,
        examLabel: examLabelForSubject(subject),
        counts,
        total,
        doneCount,
        progressPercent: total === 0 ? null : Math.round((doneCount / total) * 100),
        motif: subjectMotif(subject.id),
      }
    })
}
