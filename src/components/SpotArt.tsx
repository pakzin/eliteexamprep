/**
 * Small self-contained SVG illustrations — no dependencies, no
 * external images. Neutral grays with a single indigo accent
 * shape, so decoration never competes with the data. All
 * decorative: aria-hidden, never the only carrier of meaning.
 */

export function SubjectMotif({ motif, className }: { motif: number; className?: string }) {
  const common = {
    className,
    viewBox: '0 0 96 64',
    fill: 'none',
    'aria-hidden': true as const,
  }
  const stroke = 'currentColor'
  const accent = 'var(--brand)'
  switch (motif % 4) {
    case 1:
      // Bars, rising — progress.
      return (
        <svg {...common}>
          <rect x="14" y="34" width="12" height="18" rx="6" stroke={stroke} strokeWidth="2" />
          <rect x="34" y="24" width="12" height="28" rx="6" stroke={stroke} strokeWidth="2" />
          <rect x="54" y="14" width="12" height="38" rx="6" stroke={stroke} strokeWidth="2" />
          <circle cx="78" cy="14" r="5" fill={accent} />
        </svg>
      )
    case 2:
      // Triangle + dot — a mountain to climb.
      return (
        <svg {...common}>
          <path d="M12 52 L38 18 L56 40 L66 28 L86 52 Z" stroke={stroke} strokeWidth="2" strokeLinejoin="round" />
          <circle cx="76" cy="14" r="4" fill={accent} />
        </svg>
      )
    case 3:
      // Waves — steady rhythm.
      return (
        <svg {...common}>
          <path d="M10 24 Q22 12 34 24 T58 24 T82 24" stroke={stroke} strokeWidth="2" strokeLinecap="round" />
          <path d="M10 40 Q22 28 34 40 T58 40 T82 40" stroke={stroke} strokeWidth="2" strokeLinecap="round" />
          <circle cx="86" cy="52" r="4" fill={accent} />
        </svg>
      )
    default:
      // Rings — focus.
      return (
        <svg {...common}>
          <circle cx="48" cy="32" r="20" stroke={stroke} strokeWidth="2" />
          <circle cx="48" cy="32" r="10" stroke={stroke} strokeWidth="2" />
          <circle cx="48" cy="32" r="4" fill={accent} />
        </svg>
      )
  }
}

/** Friendly abstract spot for the Today hero: books, a spark, a rising sun. */
export function TodayHeroArt({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 180 120" fill="none" aria-hidden="true">
      <circle cx="140" cy="28" r="18" fill="var(--brand)" opacity="0.9" />
      <rect x="28" y="72" width="96" height="12" rx="6" stroke="currentColor" strokeWidth="2" />
      <rect x="36" y="56" width="80" height="12" rx="6" stroke="currentColor" strokeWidth="2" />
      <rect x="44" y="40" width="64" height="12" rx="6" stroke="currentColor" strokeWidth="2" />
      <path
        d="M138 84 l3.2 7.1 7.1 3.2 -7.1 3.2 -3.2 7.1 -3.2 -7.1 -7.1 -3.2 7.1 -3.2 z"
        fill="currentColor"
      />
      <circle cx="30" cy="24" r="4" fill="currentColor" />
      <circle cx="52" cy="14" r="3" fill="currentColor" opacity="0.6" />
    </svg>
  )
}

/** Small open-book spot for playful empty states. */
export function EmptyStateArt({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 120 80" fill="none" aria-hidden="true">
      <path
        d="M60 22 C48 12 28 12 14 18 L14 62 C28 56 48 56 60 66 C72 56 92 56 106 62 L106 18 C92 12 72 12 60 22 Z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path d="M60 22 L60 66" stroke="currentColor" strokeWidth="2" />
      <path
        d="M92 8 l1.8 4 4 1.8 -4 1.8 -1.8 4 -1.8 -4 -4 -1.8 4 -1.8 z"
        fill="var(--brand)"
      />
    </svg>
  )
}
