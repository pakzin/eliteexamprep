/**
 * Question importance — pure and unit-tested.
 *
 * Two deliberately separate signals, kept distinguishable everywhere
 * they appear (code, admin UI, student copy):
 *
 * - The AUTOMATIC signal: how often a question stem (or a stem
 *   family — the same wording with different numbers) has appeared
 *   across past papers. It is computed by frequency analysis over
 *   normalized stems (see analyzeStemFrequency) and stored on the
 *   question as `importanceScore` / `timesSeen` / `yearsSeen`.
 *   It is a signal, never a verdict: a stem seen in many years is
 *   "frequently asked", not proven important.
 * - The HUMAN flag: `isImportant`, set only by a super admin in
 *   the admin panel after review. It confirms (or overrides) the
 *   signal. Only human-flagged questions are labelled
 *   "Most important" to students.
 *
 * "Very important" is NOT finally defined here — see the open
 * questions in ITERATION_LOG.md. Everything in this module is
 * parameterized: the year threshold defaults to 3 distinct years
 * (DEFAULT_IMPORTANCE_MIN_YEARS) and every caller passes it
 * explicitly or accepts the default. Changing the definition later
 * means changing one constant / one call site, not re-extracting
 * anything: the stored counts (timesSeen / yearsSeen) do not
 * depend on the threshold.
 */

export const DEFAULT_IMPORTANCE_MIN_YEARS = 3

export interface ImportanceInput {
  /** Human-confirmed flag (superAdmin review). */
  isImportant?: boolean | null
  /** Computed signal: distinct years the stem was seen. */
  yearsSeen?: number | null
  /** Computed signal: total appearances across papers. */
  timesSeen?: number | null
  /** Computed signal score (currently = yearsSeen; see analyzeStemFrequency). */
  importanceScore?: number | null
}

export type ImportanceLabel = 'most-important' | 'frequently-asked'

export interface ImportanceDisplay {
  /** True when either the human flag or the frequency signal applies. */
  important: boolean
  /** True only for the human flag. */
  humanConfirmed: boolean
  /** True only for the automatic frequency signal. */
  signalOnly: boolean
  /** Student-facing label, or null when neither signal applies. */
  label: ImportanceLabel | null
  /** Distinct years seen (0 when unknown). */
  yearsSeen: number
  /** Total appearances (0 when unknown). */
  timesSeen: number
}

/** Is the automatic frequency signal on for this question? */
export function isSignalImportant(
  input: ImportanceInput,
  minYears: number = DEFAULT_IMPORTANCE_MIN_YEARS,
): boolean {
  const years = input.yearsSeen ?? input.importanceScore ?? 0
  return years >= minYears
}

/**
 * Resolve what a student should be shown for a question. The human
 * flag wins the wording: a human-confirmed question is "Most
 * important"; a signal-only question is "Frequently asked".
 * Nothing is shown when neither applies.
 */
export function resolveImportanceDisplay(
  input: ImportanceInput,
  minYears: number = DEFAULT_IMPORTANCE_MIN_YEARS,
): ImportanceDisplay {
  const humanConfirmed = input.isImportant === true
  const signal = isSignalImportant(input, minYears)
  const yearsSeen = Math.max(0, input.yearsSeen ?? input.importanceScore ?? 0)
  const timesSeen = Math.max(0, input.timesSeen ?? 0)
  return {
    important: humanConfirmed || signal,
    humanConfirmed,
    signalOnly: !humanConfirmed && signal,
    label: humanConfirmed ? 'most-important' : signal ? 'frequently-asked' : null,
    yearsSeen,
    timesSeen,
  }
}

/** Student-facing copy for a display label. Kept distinct on purpose. */
export function importanceLabelText(label: ImportanceLabel | null): string | null {
  if (label === 'most-important') return 'Most important'
  if (label === 'frequently-asked') return 'Frequently asked'
  return null
}

// --- Stem normalization + frequency analysis -------------------------------

/**
 * Normalize a question stem into a "stem family" key for frequency
 * analysis. Same wording with different numbers groups together
 * (numbers become `#`; single-letter variables become `v`), because
 * past papers repeat a stem family with fresh constants. LaTeX
 * delimiters, punctuation and case are dropped. This is
 * deliberately coarse: two genuinely different questions that
 * share a wording template will group together, which is why the
 * result is only ever a signal for human review, never a
 * deduplication key. Stems that normalize to fewer than 3 words
 * return '' (too short to group meaningfully).
 */
export function normalizeStem(stem: string): string {
  const cleaned = stem
    .replace(/\$+/g, ' ')
    .replace(/\\[a-zA-Z]+/g, ' ')
    .replace(/[{}^_]/g, ' ')
    .toLowerCase()
  // Tokenize into letter-runs and digit-runs, so embedded
  // constants split out: "3kx2" -> "#", "kx", "#", matching
  // "2kx5" -> "#", "kx", "#". A plain split on non-alphanumerics
  // would keep "3kx2" whole and never group the family.
  const tokens = (cleaned.match(/[a-z]+|\d+/g) ?? []).map((tok) => {
    if (/^\d+$/.test(tok)) return '#'
    if (/^[a-z]$/.test(tok)) return 'v'
    return tok
  })
  if (tokens.length < 3) return ''
  return tokens.join(' ')
}

export interface StemOccurrence {
  /** Raw stem text as extracted from a paper. */
  stem: string
  /** Sitting year, e.g. 2025. */
  year: number
  /** Paper key for the sitting, e.g. "9709-2025-may-june-qp-1-1". */
  paperKey: string
}

export interface StemFrequency {
  normalizedStem: string
  /** A representative raw stem (the first seen). */
  exampleStem: string
  /** Total appearances across papers/variants. */
  timesSeen: number
  /** Distinct years seen. */
  yearsSeen: number
  /** Distinct years, ascending. */
  years: number[]
  /** Distinct paper keys. */
  paperKeys: string[]
  /**
   * Computed importance score. Currently the distinct-year count:
   * a stem family seen in 4 distinct years scores 4, whatever its
   * per-year repeat count. Repeat appearances within one year do
   * not inflate the score.
   */
  importanceScore: number
  /** Signal on at the given threshold (default: 3+ distinct years). */
  signalImportant: boolean
}

export interface FrequencyAnalysis {
  stems: StemFrequency[]
  /** Occurrences too short to normalize (skipped, counted honestly). */
  skippedShort: number
  /** Total occurrences analysed (including skipped). */
  totalOccurrences: number
}

/**
 * Frequency analysis over normalized stems across years/variants.
 * The threshold is parameterized; the stored counts never depend
 * on it. One occurrence per (stem, paperKey) is counted: the same
 * stem twice in one paper still counts once for that paper, so a
 * long paper cannot inflate its own frequency.
 */
export function analyzeStemFrequency(
  occurrences: StemOccurrence[],
  opts: { minYears?: number } = {},
): FrequencyAnalysis {
  const minYears = opts.minYears ?? DEFAULT_IMPORTANCE_MIN_YEARS
  const byStem = new Map<string, { exampleStem: string; papers: Map<string, number>; years: Set<number> }>()
  let skippedShort = 0
  for (const occ of occurrences) {
    const key = normalizeStem(occ.stem)
    if (!key) {
      skippedShort++
      continue
    }
    let entry = byStem.get(key)
    if (!entry) {
      entry = { exampleStem: occ.stem, papers: new Map(), years: new Set() }
      byStem.set(key, entry)
    }
    if (!entry.papers.has(occ.paperKey)) entry.papers.set(occ.paperKey, occ.year)
    entry.years.add(occ.year)
  }
  const stems: StemFrequency[] = [...byStem.entries()]
    .map(([normalizedStem, entry]) => {
      const years = [...entry.years].sort((a, b) => a - b)
      return {
        normalizedStem,
        exampleStem: entry.exampleStem,
        timesSeen: entry.papers.size,
        yearsSeen: years.length,
        years,
        paperKeys: [...entry.papers.keys()].sort(),
        importanceScore: years.length,
        signalImportant: years.length >= minYears,
      }
    })
    .sort((a, b) => b.yearsSeen - a.yearsSeen || b.timesSeen - a.timesSeen || a.normalizedStem.localeCompare(b.normalizedStem))
  return { stems, skippedShort, totalOccurrences: occurrences.length }
}
