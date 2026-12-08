'use client'

/**
 * Payload admin login-page logo (graphics.Logo in payload.config.ts).
 *
 * Pure inline SVG — no external image to break, no font dependency.
 * The wordmark uses `currentColor` so it follows the admin panel's
 * light/dark theme; only the indigo mark is a fixed brand colour.
 * Takes no props: Payload renders its Logo graphic as a bare
 * component, like its own `PayloadLogo: React.FC`.
 */
export default function AdminLogo() {
  return (
    <span
      role="img"
      aria-label="Elite Exam Prep"
      title="Elite Exam Prep"
      style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}
    >
      <svg width="34" height="34" viewBox="0 0 34 34" aria-hidden="true" focusable="false">
        <rect width="34" height="34" rx="8" fill="#4f46e5" />
        <text
          x="17"
          y="24"
          textAnchor="middle"
          fill="#ffffff"
          fontSize="21"
          fontWeight="700"
          fontFamily="Georgia, 'Times New Roman', serif"
        >
          Σ
        </text>
      </svg>
      <span style={{ fontSize: 21, fontWeight: 700, letterSpacing: '-0.01em', whiteSpace: 'nowrap' }}>
        Elite Exam Prep
      </span>
    </span>
  )
}
