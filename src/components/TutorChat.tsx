'use client'

import * as React from 'react'
import { MathBlock } from '@/components/MathText'
import { Button } from '@/components/ui/button'
import { TUTOR_SUGGESTED_PROMPTS, type TutorChatContextKind } from '@/lib/tutor'
import { cn } from '@/lib/utils'

interface ChatMessage {
  role: 'student' | 'tutor'
  text: string
}

const CONTEXT_OPTIONS: { kind: TutorChatContextKind; label: string; note: string }[] = [
  { kind: 'general', label: 'General', note: 'Clear explanations, no quiz answers.' },
  { kind: 'quiz', label: 'Quiz help', note: 'Small hints only — never the answer.' },
  { kind: 'lecture', label: 'Lecture & notes', note: 'Full explanations allowed.' },
]

/**
 * Tutor chat. Never renders a fabricated tutor answer: replies
 * come only from POST /api/app/tutor/chat, and while the AI is
 * not configured the chat shows the not-configured notice and
 * stays out of the way of the guidance panel.
 */
export function TutorChat({ configured, topicId }: { configured: boolean; topicId?: string }) {
  const [messages, setMessages] = React.useState<ChatMessage[]>([])
  const [input, setInput] = React.useState('')
  const [kind, setKind] = React.useState<TutorChatContextKind>('general')
  const [loading, setLoading] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const listRef = React.useRef<HTMLDivElement>(null)

  React.useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight })
  }, [messages, loading])

  async function send(text: string) {
    const message = text.trim()
    if (!message || loading || !configured) return
    setError(null)
    setMessages((prev) => [...prev, { role: 'student', text: message }])
    setInput('')
    setLoading(true)
    try {
      const res = await fetch('/api/app/tutor/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message, context: { kind, topicId } }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) {
        setError(data?.error ?? 'Could not get a tutor reply.')
        return
      }
      setMessages((prev) => [...prev, { role: 'tutor', text: data.reply }])
    } catch {
      setError('Could not reach the tutor. Check your connection and try again.')
    } finally {
      setLoading(false)
    }
  }

  if (!configured) {
    return (
      <div className="rounded-xl border bg-card p-5" role="status">
        <h2 className="text-lg font-semibold">Ask the tutor</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The AI tutor is not switched on for your institute yet. Your guidance on this page still works — it is
          built from your own practice data, and your institute can switch the chat on later without changing
          anything here.
        </p>
      </div>
    )
  }

  return (
    <section aria-label="Ask the tutor" className="rounded-xl border bg-card p-4 sm:p-5">
      <h2 className="text-lg font-semibold">Ask the tutor</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Ask in your own words. In quiz help the tutor only gives small hints — it never gives the answer away.
      </p>

      <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="What are you working on?">
        {CONTEXT_OPTIONS.map((option) => (
          <button
            key={option.kind}
            type="button"
            onClick={() => setKind(option.kind)}
            aria-pressed={kind === option.kind}
            title={option.note}
            className={cn(
              'min-h-9 rounded-full border px-3 py-1.5 text-sm font-medium',
              kind === option.kind ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-accent',
            )}
          >
            {option.label}
          </button>
        ))}
      </div>

      <div ref={listRef} className="mt-4 max-h-96 space-y-3 overflow-y-auto" aria-live="polite">
        {messages.length === 0 && (
          <p className="text-sm text-muted-foreground">
            No messages yet. Try one of the suggestions, or ask your own question.
          </p>
        )}
        {messages.map((m, i) => (
          <div key={i} className={cn('flex', m.role === 'student' ? 'justify-end' : 'justify-start')}>
            <div
              className={cn(
                'max-w-[85%] rounded-xl px-3 py-2 text-sm leading-relaxed',
                m.role === 'student' ? 'bg-primary text-primary-foreground' : 'bg-muted',
              )}
            >
              {m.role === 'tutor' ? <MathBlock text={m.text} className="text-sm leading-relaxed" /> : m.text}
            </div>
          </div>
        ))}
        {loading && <p className="text-sm text-muted-foreground">The tutor is thinking…</p>}
      </div>

      {error && (
        <p className="mt-3 text-sm text-destructive" role="alert">
          {error}
        </p>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        {TUTOR_SUGGESTED_PROMPTS.map((prompt) => (
          <button
            key={prompt}
            type="button"
            onClick={() => setInput(prompt)}
            className="min-h-9 rounded-full border px-3 py-1.5 text-sm text-muted-foreground hover:bg-accent"
          >
            {prompt}
          </button>
        ))}
      </div>

      <form
        className="mt-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          void send(input)
        }}
      >
        <label htmlFor="tutor-message" className="sr-only">
          Message to the tutor
        </label>
        <input
          id="tutor-message"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask the tutor…"
          maxLength={2000}
          className="min-h-11 flex-1 rounded-lg border bg-background px-3 text-sm"
        />
        <Button type="submit" loading={loading} disabled={!input.trim()}>
          Send
        </Button>
      </form>
    </section>
  )
}
