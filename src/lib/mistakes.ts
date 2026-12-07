/**
 * Mistake log computation — pure and unit-tested.
 *
 * A question is a current mistake when its latest attempt is wrong,
 * or when it was answered wrong and has been answered correctly
 * fewer than twice since. Once it has been answered correctly
 * twice after the latest wrong attempt, it counts as resolved.
 */

export interface MistakeAttempt {
  questionId: string
  isCorrect: boolean
  attemptedAt: string | Date
  response: string
}

export interface MistakeEntry {
  questionId: string
  latestWrongAt: string | Date
  latestWrongResponse: string
  correctAfterWrong: number
  totalAttempts: number
  resolved: boolean
}

export function computeMistakes(attempts: MistakeAttempt[]): MistakeEntry[] {
  const byQuestion = new Map<string, MistakeAttempt[]>()
  for (const a of attempts) {
    const list = byQuestion.get(a.questionId) ?? []
    list.push(a)
    byQuestion.set(a.questionId, list)
  }
  const entries: MistakeEntry[] = []
  for (const [questionId, list] of byQuestion) {
    const sorted = [...list].sort(
      (a, b) => new Date(b.attemptedAt).getTime() - new Date(a.attemptedAt).getTime(),
    )
    const latestWrongIndex = sorted.findIndex((a) => !a.isCorrect)
    if (latestWrongIndex === -1) continue
    const correctAfterWrong = sorted.slice(0, latestWrongIndex).filter((a) => a.isCorrect).length
    const wrong = sorted[latestWrongIndex]
    entries.push({
      questionId,
      latestWrongAt: wrong.attemptedAt,
      latestWrongResponse: wrong.response,
      correctAfterWrong,
      totalAttempts: sorted.length,
      resolved: correctAfterWrong >= 2,
    })
  }
  return entries.sort((a, b) => new Date(b.latestWrongAt).getTime() - new Date(a.latestWrongAt).getTime())
}
