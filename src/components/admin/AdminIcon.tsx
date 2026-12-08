'use client'

/**
 * Payload admin navigation icon (graphics.Icon in payload.config.ts).
 *
 * The same indigo Σ mark as AdminLogo, drawn as pure inline SVG so
 * the collapsed nav never shows a broken external image. Takes no
 * props: Payload renders its Icon graphic as a bare component.
 */
export default function AdminIcon() {
  return (
    <span role="img" aria-label="Elite Exam Prep" title="Elite Exam Prep" style={{ display: 'inline-flex' }}>
      <svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true" focusable="false">
        <rect width="32" height="32" rx="7" fill="#4f46e5" />
        <text
          x="16"
          y="23"
          textAnchor="middle"
          fill="#ffffff"
          fontSize="20"
          fontWeight="700"
          fontFamily="Georgia, 'Times New Roman', serif"
        >
          Σ
        </text>
      </svg>
    </span>
  )
}
