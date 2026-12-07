/**
 * AI hints gateway (Increment 2 foundation, OFF by default).
 *
 * One server-side function calls an OpenAI-compatible chat-completions
 * endpoint through env vars (AI_PROVIDER, AI_API_KEY, AI_MODEL),
 * validates the response with Zod, and rejects any hint that leaks
 * the final numeric answer. Nothing is ever presented as working
 * unless AI_API_KEY is set — see `aiEnabled()` and the UI guards.
 *
 * The fetch and logging are injected so unit tests can mock them;
 * production callers pass the real fetch and a logger that writes
 * to the `aiRequests` collection.
 */

import { z } from 'zod'

export const aiEnabled = (): boolean => Boolean(process.env.AI_API_KEY)

export const MAX_AI_REQUESTS_PER_DAY = 20

const aiHintResponseSchema = z.object({
  hint: z.string().min(1).max(500),
})

export type AiRequestType = 'hint' | 'explainMistake'

/**
 * Leak check: a hint must not hand over the final answer. For
 * answers of 2+ characters, any verbatim occurrence leaks. For
 * single-character MCQ answers, only an explicit "answer is X" /
 * "option X" phrasing counts — otherwise every hint mentioning a
 * letter would be rejected.
 */
export function hintLeaksAnswer(hint: string, correctAnswer: string): boolean {
  const answer = correctAnswer.trim()
  if (!answer) return false
  if (answer.length >= 2) {
    return hint.toLowerCase().includes(answer.toLowerCase())
  }
  const pattern = new RegExp(`\\b(answer is|option)\\s+${answer.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i')
  return pattern.test(hint)
}

export function validateAiHint(raw: unknown, correctAnswer: string): { hint?: string; error?: string } {
  const parsed = aiHintResponseSchema.safeParse(raw)
  if (!parsed.success) {
    return { error: 'The AI response did not contain a valid hint.' }
  }
  const hint = parsed.data.hint.trim()
  if (hintLeaksAnswer(hint, correctAnswer)) {
    return { error: 'The AI hint revealed the final answer, so it was withheld.' }
  }
  return { hint }
}

export interface AiGatewayDeps {
  fetchFn?: typeof fetch
  onLog?: (entry: { tokens: number; latencyMs: number; type: AiRequestType }) => Promise<void> | void
}

export async function requestAiHint(opts: {
  questionText: string
  studentAnswer: string
  correctAnswer: string
  type: AiRequestType
  provider?: string
  apiKey?: string
  model?: string
  deps?: AiGatewayDeps
}): Promise<{ hint?: string; error?: string }> {
  const provider = opts.provider ?? process.env.AI_PROVIDER ?? 'https://api.openai.com/v1'
  const apiKey = opts.apiKey ?? process.env.AI_API_KEY
  const model = opts.model ?? process.env.AI_MODEL ?? 'gpt-4o-mini'
  if (!apiKey) return { error: 'AI hints are not configured.' }

  const system =
    opts.type === 'hint'
      ? 'You are a maths tutor. Give one short hint (max 500 characters) that helps the student take the next step. Never state the final numeric answer or the worked solution.'
      : 'You are a maths tutor. Explain, in at most 500 characters, where the student\'s working likely went wrong. Never state the final numeric answer directly.'
  const started = Date.now()
  const fetchFn = opts.deps?.fetchFn ?? fetch
  let res: Response
  try {
    res = await fetchFn(`${provider.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: system },
          {
            role: 'user',
            content: `Question: ${opts.questionText}\nStudent answer: ${opts.studentAnswer}`,
          },
        ],
        max_tokens: 200,
        temperature: 0.3,
      }),
    })
  } catch {
    return { error: 'The AI service could not be reached.' }
  }
  const latencyMs = Date.now() - started
  if (!res.ok) return { error: 'The AI service returned an error.' }
  const json = (await res.json().catch(() => null)) as {
    choices?: { message?: { content?: string } }[]
    usage?: { total_tokens?: number }
  } | null
  const content = json?.choices?.[0]?.message?.content ?? ''
  // Providers return free text; the gateway treats the whole reply as
  // the hint candidate and validates length + leak before using it.
  const validated = validateAiHint({ hint: content }, opts.correctAnswer)
  if (validated.hint && opts.deps?.onLog) {
    await opts.deps.onLog({ tokens: json?.usage?.total_tokens ?? 0, latencyMs, type: opts.type })
  }
  return validated
}
