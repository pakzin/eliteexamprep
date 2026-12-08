import type { MasteryLabel } from '@/lib/mastery'
import { Badge } from '@/components/ui/badge'

/** Mastery badge: colour AND a text label, always. Grey = not enough data. */
export function MasteryBadge({ label }: { label: MasteryLabel }) {
  const variant =
    label === 'Secure'
      ? 'success'
      : label === 'Developing'
        ? 'warning'
        : label === 'Weak'
          ? 'destructive'
          : 'secondary'
  return <Badge variant={variant}>{label}</Badge>
}
