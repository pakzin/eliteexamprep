import { MASTERY_STYLES, type MasteryLabel } from '@/lib/mastery'

export function MasteryBadge({ label }: { label: MasteryLabel }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${MASTERY_STYLES[label]}`}>
      {label}
    </span>
  )
}
