import { Badge } from '@/components/ui/badge'
import { importanceLabelText, type ImportanceDisplay } from '@/lib/question-importance'

/**
 * Student-facing importance marker. The wording keeps the two
 * signals apart on purpose: "Most important" only for the
 * human-confirmed flag, "Frequently asked" for the automatic
 * frequency signal. Renders nothing when neither applies.
 * Neutral palette, semantic amber only for the confirmed flag.
 */
export function ImportanceBadge({ importance }: { importance: ImportanceDisplay | null | undefined }) {
  if (!importance?.label) return null
  const text = importanceLabelText(importance.label)
  if (!text) return null
  if (importance.label === 'most-important') {
    return (
      <Badge variant="warning" title="Confirmed important after review">
        {text}
      </Badge>
    )
  }
  return (
    <Badge variant="outline" title={`This kind of question has appeared in ${importance.yearsSeen} different years`}>
      {text}
    </Badge>
  )
}
