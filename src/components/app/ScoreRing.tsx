/** Circular score ring: percentage with a label, always with text (never colour alone). */
export function ScoreRing({
  percentage,
  label,
  size = 120,
}: {
  percentage: number
  label: string
  size?: number
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(percentage)))
  const stroke = 10
  const radius = (size - stroke) / 2
  const circumference = 2 * Math.PI * radius
  const offset = circumference - (clamped / 100) * circumference
  return (
    <div className="flex flex-col items-center gap-1" role="img" aria-label={`${label}: ${clamped} percent`}>
      <div className="relative" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
          <circle cx={size / 2} cy={size / 2} r={radius} fill="none" strokeWidth={stroke} className="stroke-muted" />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            strokeWidth={stroke}
            strokeLinecap="round"
            className="stroke-primary"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-2xl font-bold tnum">{clamped}%</span>
        </div>
      </div>
      <span className="text-muted-foreground text-xs">{label}</span>
    </div>
  )
}
