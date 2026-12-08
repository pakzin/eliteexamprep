import { Badge } from '@/components/ui/badge'

const STATUS_VARIANTS = {
  'not started': 'secondary',
  'in progress': 'warning',
  completed: 'success',
  late: 'destructive',
} as const

/** Per-student assignment status, rendered as text AND colour (never colour alone). */
export function AssignmentStatusBadge({ status }: { status: string }) {
  const variant = (STATUS_VARIANTS as Record<string, 'secondary' | 'warning' | 'success' | 'destructive'>)[status] ?? 'secondary'
  return <Badge variant={variant}>{status}</Badge>
}
